package app.pianomg.nativemidi;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Digital pianos for the app, over android.media.midi (Android 6 and later). The app's WebView has
 * no Web MIDI, so this listens to every connected keyboard and passes each complete MIDI message to
 * the web side as a "message" event. "devices" fires when a keyboard comes or goes.
 *
 * USB pianos appear by themselves. Bluetooth (BLE MIDI) pianos do not: Android's own Bluetooth
 * settings cannot pair them, so the app searches for them itself, connects with
 * MidiManager.openBluetoothDevice, remembers the piano and reconnects whenever it is switched on
 * near the tablet. "bluetooth" events report each step in plain terms, and a short log of what
 * happened can be shared when a connection misbehaves.
 *
 * Only messages from keyboard to app are handled (notes, pedal and so on); system exclusive and
 * timing messages are dropped.
 */
@CapacitorPlugin(
    name = "NativeMidi",
    permissions = {
        // Android 12 and later: "Nearby devices".
        @Permission(alias = "nearby", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT }),
        // Android 11 and earlier (and Fire OS): searching for Bluetooth devices needs location.
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
public class NativeMidiPlugin extends Plugin {

    /** The BLE MIDI service every Bluetooth MIDI instrument advertises. */
    private static final UUID MIDI_SERVICE = UUID.fromString("03B80E5A-EDE8-4B33-A751-6CE34EC4C700");
    private static final String PREFS = "pianomg-native-midi";
    private static final long SEARCH_MS = 15000;
    private static final long CONNECT_TIMEOUT_MS = 20000;
    private static final int LOG_LINES = 80;

    private MidiManager manager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<Integer, Opened> opened = new HashMap<>();
    private boolean running = false;

    // Bluetooth state, touched only on the main thread.
    private String state = "off"; // off, searching, waiting, connecting, connected
    private String problem = null; // bluetoothOff, permission, locationOff, unsupported, scanFailed, connectFailed
    private MidiDevice bleDevice = null; // held for as long as the piano should stay connected
    private String connectingAddress = null;
    private int failedConnects = 0;
    private ScanCallback activeScan = null;
    private boolean scanIsSearch = false;
    private final Set<String> seenOthers = new HashSet<>();
    private final Map<String, JSObject> found = new HashMap<>();
    private boolean paused = false;
    private final ArrayDeque<String> log = new ArrayDeque<>();

    private static final class Opened {
        final MidiDeviceInfo info;
        final MidiDevice device;
        final boolean ours; // our Bluetooth connection: closing ports must not drop it
        final List<MidiOutputPort> ports = new ArrayList<>();

        Opened(MidiDeviceInfo info, MidiDevice device, boolean ours) {
            this.info = info;
            this.device = device;
            this.ours = ours;
        }
    }

    private final MidiManager.DeviceCallback callback = new MidiManager.DeviceCallback() {
        @Override
        public void onDeviceAdded(MidiDeviceInfo info) {
            open(info);
        }

        @Override
        public void onDeviceRemoved(MidiDeviceInfo info) {
            if (bleDevice != null && bleDevice.getInfo().getId() == info.getId()) {
                note("The piano disconnected (switched off, out of range, or the tablet dropped it).");
                lostPiano();
            }
            close(info.getId());
            sendDevices();
        }
    };

    @Override
    public void load() {
        note("Started on " + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
    }

    // ---------------------------------------------------------------- listening to keyboards

    @PluginMethod
    public void start(PluginCall call) {
        handler.post(() -> {
            if (!ensureManager()) {
                call.reject("This tablet does not support MIDI keyboards.", "unsupported");
                return;
            }
            if (!running) {
                running = true;
                manager.registerDeviceCallback(callback, handler);
                for (MidiDeviceInfo info : manager.getDevices()) open(info);
                attachBle();
                // A remembered Bluetooth piano is reconnected whenever MIDI is the input.
                if (bleDevice == null && rememberedAddress() != null && !"connecting".equals(state)) waitForPiano();
            }
            JSObject result = new JSObject();
            result.put("devices", devicesArray());
            call.resolve(result);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        handler.post(() -> {
            shutdown();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        shutdown();
        stopScan();
        if (bleDevice != null) closeQuietly(bleDevice);
        bleDevice = null;
    }

    @Override
    protected void handleOnPause() {
        // Android throttles searches in the background; stop and pick up again on return.
        paused = true;
        if (activeScan != null) {
            boolean search = scanIsSearch;
            stopScan();
            if (search) setState("off", null);
        }
    }

    @Override
    protected void handleOnResume() {
        paused = false;
        if (running && bleDevice == null && rememberedAddress() != null && !"connecting".equals(state)) waitForPiano();
    }

    private boolean ensureManager() {
        if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI)) return false;
        if (manager == null) manager = (MidiManager) getContext().getSystemService(Context.MIDI_SERVICE);
        return manager != null;
    }

    private void shutdown() {
        if (!running) return;
        running = false;
        manager.unregisterDeviceCallback(callback);
        for (Integer id : new ArrayList<>(opened.keySet())) close(id);
        // Stop looking for the piano, but keep it connected if it already is.
        if (activeScan != null && !scanIsSearch) {
            stopScan();
            if ("waiting".equals(state)) setState("off", null);
        }
    }

    /** Open a keyboard and listen to every port it sends notes on. */
    private void open(MidiDeviceInfo info) {
        if (!running || opened.containsKey(info.getId()) || info.getOutputPortCount() == 0) return;
        if (info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH) {
            // Our own piano is attached from the device we hold (attachBle); opening it a second
            // time from here can confuse Android's Bluetooth MIDI service.
            if (bleDevice != null && bleDevice.getInfo().getId() == info.getId()) return;
            String address = bluetoothAddress(info);
            if (address != null && address.equals(connectingAddress)) return;
            if (address != null && address.equals(rememberedAddress())) {
                // Our piano, connected by another app (PianOMG or KeyQuest): share it.
                if (bleDevice == null) adoptShared(address);
                return;
            }
        }
        manager.openDevice(info, device -> {
            if (device == null) return;
            if (!running || opened.containsKey(info.getId())) {
                closeQuietly(device);
                return;
            }
            listenTo(info, device, false);
        }, handler);
    }

    private void listenTo(MidiDeviceInfo info, MidiDevice device, boolean ours) {
        Opened entry = new Opened(info, device, ours);
        String deviceId = String.valueOf(info.getId());
        for (int i = 0; i < info.getOutputPortCount(); i++) {
            MidiOutputPort port = device.openOutputPort(i);
            if (port == null) continue;
            port.connect(new Framer(deviceId));
            entry.ports.add(port);
        }
        opened.put(info.getId(), entry);
        sendDevices();
    }

    private void attachBle() {
        if (!running || bleDevice == null) return;
        MidiDeviceInfo info = bleDevice.getInfo();
        if (opened.containsKey(info.getId())) {
            Opened other = opened.get(info.getId());
            if (other != null && other.ours) return;
            close(info.getId()); // opened before we knew it was ours
        }
        listenTo(info, bleDevice, true);
    }

    private void close(int id) {
        Opened entry = opened.remove(id);
        if (entry == null) return;
        for (MidiOutputPort port : entry.ports) {
            try {
                port.close();
            } catch (IOException ignored) {
            }
        }
        if (!entry.ours) closeQuietly(entry.device);
    }

    private static void closeQuietly(MidiDevice device) {
        try {
            device.close();
        } catch (IOException ignored) {
        }
    }

    private static String bluetoothAddress(MidiDeviceInfo info) {
        Object bt = info.getProperties().get(MidiDeviceInfo.PROPERTY_BLUETOOTH_DEVICE);
        return bt instanceof BluetoothDevice ? ((BluetoothDevice) bt).getAddress() : null;
    }

    private void sendDevices() {
        JSObject data = new JSObject();
        data.put("devices", devicesArray());
        notifyListeners("devices", data);
    }

    private JSArray devicesArray() {
        JSArray list = new JSArray();
        for (Opened entry : opened.values()) {
            Bundle props = entry.info.getProperties();
            String name = props.getString(MidiDeviceInfo.PROPERTY_NAME);
            if (name == null) name = props.getString(MidiDeviceInfo.PROPERTY_PRODUCT);
            if (entry.ours && rememberedName() != null) name = rememberedName();
            String maker = props.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER);
            JSObject d = new JSObject();
            d.put("id", String.valueOf(entry.info.getId()));
            d.put("name", name != null ? name : "MIDI keyboard");
            d.put("manufacturer", maker != null ? maker : "");
            d.put("bluetooth", entry.info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH);
            list.put(d);
        }
        return list;
    }

    // ---------------------------------------------------------------- what this tablet can do

    @PluginMethod
    public void capabilities(PluginCall call) {
        handler.post(() -> {
            JSObject r = new JSObject();
            BluetoothAdapter adapter = adapter();
            r.put("midi", ensureManager());
            r.put("bluetoothLe", getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE));
            r.put("bluetoothMidi", bluetoothMidiService());
            r.put("bluetoothOn", adapter != null && adapter.isEnabled());
            r.put("permission", Build.VERSION.SDK_INT >= 31 ? "nearby" : "location");
            r.put("permissionGranted", hasScanPermission());
            r.put("locationOn", Build.VERSION.SDK_INT >= 31 || locationOn());
            r.put("maker", Build.MANUFACTURER);
            r.put("model", Build.MODEL);
            r.put("android", Build.VERSION.RELEASE);
            r.put("sdk", Build.VERSION.SDK_INT);
            call.resolve(r);
        });
    }

    /** Android's Bluetooth MIDI service: without it, openBluetoothDevice can never work. */
    private boolean bluetoothMidiService() {
        if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) return false;
        try {
            getContext().getPackageManager().getPackageInfo("com.android.bluetoothmidiservice", 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private BluetoothAdapter adapter() {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return bm != null ? bm.getAdapter() : null;
    }

    private boolean hasScanPermission() {
        return getPermissionState(Build.VERSION.SDK_INT >= 31 ? "nearby" : "location") == PermissionState.GRANTED;
    }

    private boolean locationOn() {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled();
        return lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
    }

    /** The first problem standing in the way of a Bluetooth search, or null if there is none. */
    private String blocker() {
        if (!ensureManager() || !bluetoothMidiService()) return "unsupported";
        BluetoothAdapter adapter = adapter();
        if (adapter == null) return "unsupported";
        if (!hasScanPermission()) return "permission";
        if (!adapter.isEnabled()) return "bluetoothOff";
        if (Build.VERSION.SDK_INT < 31 && !locationOn()) return "locationOff";
        return null;
    }

    // ---------------------------------------------------------------- finding a Bluetooth piano

    /** Search for Bluetooth pianos for 15 seconds; each one found is sent as a "found" event. */
    @PluginMethod
    public void findPianos(PluginCall call) {
        handler.post(() -> {
            String b = blocker();
            if ("permission".equals(b)) {
                note("Asking for permission to search for Bluetooth devices.");
                requestPermissionForAlias(Build.VERSION.SDK_INT >= 31 ? "nearby" : "location", call, "afterPermission");
                return;
            }
            beginSearch(call);
        });
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        handler.post(() -> {
            if (!hasScanPermission()) {
                note("Permission refused.");
                setState(bleDevice != null ? "connected" : "off", "permission");
                call.reject("Permission to search for the piano was refused.", "permission");
                return;
            }
            note("Permission granted.");
            beginSearch(call);
        });
    }

    private void beginSearch(PluginCall call) {
        String b = blocker();
        if (b != null) {
            note("Can't search: " + b);
            setState(bleDevice != null ? "connected" : "off", b);
            call.reject(b, b);
            return;
        }
        found.clear();
        seenOthers.clear();
        // Pianos already connected (by another app, or by this one) don't advertise, so a search
        // can't see them: list them first.
        for (MidiDeviceInfo info : manager.getDevices()) {
            String address = info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH ? bluetoothAddress(info) : null;
            if (address == null || found.containsKey(address)) continue;
            String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
            JSObject piano = new JSObject();
            piano.put("address", address);
            piano.put("name", name != null && !name.isEmpty() ? name : "Bluetooth piano");
            piano.put("signal", 0);
            piano.put("connected", true);
            found.put(address, piano);
            note("Already connected: " + piano.getString("name") + ".");
            notifyListeners("found", piano);
        }
        if (!startScan(true, null)) {
            call.reject("scanFailed", "scanFailed");
            return;
        }
        note("Searching for Bluetooth pianos…");
        setState("searching", null);
        handler.postDelayed(searchTimeout, SEARCH_MS);
        call.resolve();
    }

    private final Runnable searchTimeout = () -> {
        if (activeScan == null || !scanIsSearch) return;
        stopScan();
        note("Search finished: " + found.size() + " piano(s), " + seenOthers.size() + " other Bluetooth device(s).");
        finishSearch();
    };

    private void finishSearch() {
        JSObject r = new JSObject();
        r.put("pianos", found.size());
        r.put("others", seenOthers.size());
        notifyListeners("searchDone", r);
        afterScanState();
    }

    private void afterScanState() {
        if (bleDevice != null) setState("connected", null);
        else if (running && rememberedAddress() != null) waitForPiano();
        else setState("off", null);
    }

    @PluginMethod
    public void stopFinding(PluginCall call) {
        handler.post(() -> {
            if (activeScan != null && scanIsSearch) {
                handler.removeCallbacks(searchTimeout);
                stopScan();
                note("Search stopped.");
                afterScanState();
            }
            call.resolve();
        });
    }

    /** Connect this piano now, remember it, and reconnect it whenever it comes back. */
    @PluginMethod
    public void useBluetoothPiano(PluginCall call) {
        String address = call.getString("address");
        String name = call.getString("name", "Bluetooth piano");
        handler.post(() -> {
            if (address == null || !BluetoothAdapter.checkBluetoothAddress(address)) {
                call.reject("No such piano.");
                return;
            }
            handler.removeCallbacks(searchTimeout);
            stopScan();
            if (bleDevice != null && !address.equals(bluetoothAddress(bleDevice.getInfo()))) disconnectPiano();
            prefs().edit().putString("address", address).putString("name", name).apply();
            note("Remembering " + name + ".");
            failedConnects = 0;
            if (bleDevice != null) setState("connected", null);
            else connect(address);
            call.resolve();
        });
    }

    @PluginMethod
    public void forgetBluetoothPiano(PluginCall call) {
        handler.post(() -> {
            handler.removeCallbacks(searchTimeout);
            stopScan();
            disconnectPiano();
            prefs().edit().clear().apply();
            note("Forgot the Bluetooth piano.");
            setState("off", null);
            call.resolve();
        });
    }

    /** Try again now, for the "Reconnect" button. */
    @PluginMethod
    public void reconnect(PluginCall call) {
        handler.post(() -> {
            String address = rememberedAddress();
            if (address == null) {
                call.resolve();
                return;
            }
            note("Reconnect asked for.");
            stopScan();
            disconnectPiano();
            failedConnects = 0;
            waitForPiano();
            call.resolve();
        });
    }

    @PluginMethod
    public void bluetoothStatus(PluginCall call) {
        handler.post(() -> call.resolve(statusObject()));
    }

    // ---------------------------------------------------------------- connecting

    /** Look for the remembered piano (it may be switched off) and connect as soon as it appears. */
    private void waitForPiano() {
        String address = rememberedAddress();
        if (address == null || paused) return;
        if (bleDevice != null) {
            setState("connected", null);
            return;
        }
        String b = blocker();
        if (b != null) {
            note("Can't look for the piano: " + b);
            setState("waiting", b);
            return;
        }
        if (adoptShared(address)) return;
        if (activeScan != null && !scanIsSearch) return; // already waiting
        stopScan();
        if (startScan(false, address)) {
            note("Waiting for " + rememberedName() + " to be switched on…");
            setState("waiting", null);
        }
    }

    private void connect(String address) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !ensureManager()) return;
        String b = blocker();
        if (b != null) {
            setState("waiting", b);
            return;
        }
        if (adoptShared(address)) return;
        BluetoothDevice device;
        try {
            device = adapter.getRemoteDevice(address);
        } catch (IllegalArgumentException e) {
            return;
        }
        connectingAddress = address;
        setState("connecting", null);
        note("Connecting to " + rememberedName() + "…");
        final long started = System.currentTimeMillis();
        try {
            manager.openBluetoothDevice(device, midiDevice -> {
                if (!address.equals(connectingAddress)) {
                    if (midiDevice != null) closeQuietly(midiDevice); // forgotten or replaced meanwhile
                    return;
                }
                handler.removeCallbacks(connectTimeout);
                connectingAddress = null;
                if (midiDevice == null) {
                    connectFailed("Android could not open the piano.");
                    return;
                }
                bleDevice = midiDevice;
                failedConnects = 0;
                note("Connected in " + (System.currentTimeMillis() - started) / 100 / 10.0 + " s.");
                setState("connected", null);
                attachBle();
            }, handler);
        } catch (SecurityException e) {
            connectingAddress = null;
            note("Not allowed to connect: " + e.getMessage());
            setState("waiting", "permission");
            return;
        }
        handler.postDelayed(connectTimeout, CONNECT_TIMEOUT_MS);
    }

    /**
     * A Bluetooth piano holds one connection, and stops advertising while connected, so another app
     * on the tablet (PianOMG and KeyQuest) can't find it by searching. But Android shares a connected
     * piano with every app. So if this piano is already connected, hold a handle on it here too:
     * Android keeps the link while any app holds one, so the piano stays connected when the other
     * app closes. Returns false if it isn't connected.
     */
    private boolean adoptShared(String address) {
        if (!ensureManager() || bleDevice != null) return bleDevice != null;
        MidiDeviceInfo shared = sharedPiano(address);
        if (shared == null) return false;
        stopScan();
        connectingAddress = address;
        setState("connecting", null);
        manager.openDevice(shared, midiDevice -> {
            if (!address.equals(connectingAddress)) {
                if (midiDevice != null) closeQuietly(midiDevice);
                return;
            }
            connectingAddress = null;
            if (midiDevice == null) {
                note("Couldn't share the connection from the other app; will connect directly.");
                handler.postDelayed(this::waitForPiano, 1000);
                return;
            }
            bleDevice = midiDevice;
            failedConnects = 0;
            note("Using " + rememberedName() + ", already connected through another app.");
            setState("connected", null);
            attachBle();
        }, handler);
        return true;
    }

    /** The Bluetooth piano with this address, if some app on the tablet has it connected. */
    private MidiDeviceInfo sharedPiano(String address) {
        for (MidiDeviceInfo info : manager.getDevices()) {
            if (info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH && address.equals(bluetoothAddress(info))) return info;
        }
        return null;
    }

    private final Runnable connectTimeout = () -> {
        if (connectingAddress == null) return;
        connectingAddress = null;
        connectFailed("No answer from the piano within " + CONNECT_TIMEOUT_MS / 1000 + " s.");
    };

    private void connectFailed(String why) {
        failedConnects++;
        note("Connection failed (" + failedConnects + "): " + why);
        // Keep trying, but after a few failures tell the person what usually fixes it.
        if (failedConnects >= 2) {
            setState("waiting", "connectFailed");
            if (wasPairedInSettings()) note("The piano is also paired in the tablet's Bluetooth settings; removing it there often helps.");
        }
        handler.postDelayed(this::waitForPiano, 2000);
    }

    private boolean wasPairedInSettings() {
        BluetoothAdapter adapter = adapter();
        String address = rememberedAddress();
        if (adapter == null || address == null) return false;
        try {
            for (BluetoothDevice d : adapter.getBondedDevices()) if (address.equals(d.getAddress())) return true;
        } catch (SecurityException ignored) {
        }
        return false;
    }

    private void lostPiano() {
        if (bleDevice != null) closeQuietly(bleDevice);
        bleDevice = null;
        if (running) waitForPiano();
        else setState("off", null);
    }

    private void disconnectPiano() {
        connectingAddress = null;
        handler.removeCallbacks(connectTimeout);
        if (bleDevice == null) return;
        close(bleDevice.getInfo().getId());
        closeQuietly(bleDevice);
        bleDevice = null;
        sendDevices();
    }

    // ---------------------------------------------------------------- scanning

    private boolean startScan(boolean search, String address) {
        BluetoothAdapter adapter = adapter();
        BluetoothLeScanner scanner = adapter != null ? adapter.getBluetoothLeScanner() : null;
        if (scanner == null) {
            note("Bluetooth search isn't available right now (is Bluetooth switching on?).");
            setState("off", "bluetoothOff");
            return false;
        }
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                handler.post(() -> seen(this, result));
            }

            @Override
            public void onBatchScanResults(List<ScanResult> results) {
                handler.post(() -> {
                    for (ScanResult r : results) seen(this, r);
                });
            }

            @Override
            public void onScanFailed(int errorCode) {
                handler.post(() -> {
                    if (activeScan != this) return;
                    activeScan = null;
                    handler.removeCallbacks(searchTimeout);
                    note("Bluetooth search failed (code " + errorCode + "). Turning Bluetooth off and on usually clears this.");
                    setState(bleDevice != null ? "connected" : "off", "scanFailed");
                });
            }
        };
        List<ScanFilter> filters;
        ScanSettings.Builder settings = new ScanSettings.Builder();
        if (search) {
            // Unfiltered while searching, so we can tell "no piano" from "Bluetooth sees nothing".
            filters = Collections.emptyList();
            settings.setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY);
        } else {
            filters = Collections.singletonList(new ScanFilter.Builder().setDeviceAddress(address).build());
            settings.setScanMode(ScanSettings.SCAN_MODE_BALANCED);
        }
        try {
            scanner.startScan(filters, settings.build(), cb);
        } catch (SecurityException e) {
            note("Not allowed to search: " + e.getMessage());
            setState("off", "permission");
            return false;
        }
        activeScan = cb;
        scanIsSearch = search;
        return true;
    }

    private void stopScan() {
        if (activeScan == null) return;
        ScanCallback cb = activeScan;
        activeScan = null;
        BluetoothAdapter adapter = adapter();
        BluetoothLeScanner scanner = adapter != null ? adapter.getBluetoothLeScanner() : null;
        if (scanner == null) return;
        try {
            scanner.stopScan(cb);
        } catch (SecurityException | IllegalStateException ignored) {
        }
    }

    private void seen(ScanCallback cb, ScanResult result) {
        if (activeScan != cb) return;
        BluetoothDevice device = result.getDevice();
        String address = device.getAddress();
        if (!scanIsSearch) {
            // The remembered piano is on and advertising: connect.
            stopScan();
            note("Found " + rememberedName() + ".");
            connect(address);
            return;
        }
        if (!isMidi(result)) {
            seenOthers.add(address);
            return;
        }
        if (found.containsKey(address)) return;
        String name = null;
        ScanRecord record = result.getScanRecord();
        if (record != null) name = record.getDeviceName();
        if (name == null) {
            try {
                name = device.getName();
            } catch (SecurityException ignored) {
            }
        }
        JSObject piano = new JSObject();
        piano.put("address", address);
        piano.put("name", name != null && !name.isEmpty() ? name : "Bluetooth piano");
        piano.put("signal", result.getRssi());
        found.put(address, piano);
        note("Found " + piano.getString("name") + " (signal " + result.getRssi() + ").");
        notifyListeners("found", piano);
    }

    private static boolean isMidi(ScanResult result) {
        ScanRecord record = result.getScanRecord();
        if (record == null || record.getServiceUuids() == null) return false;
        for (ParcelUuid uuid : record.getServiceUuids()) if (MIDI_SERVICE.equals(uuid.getUuid())) return true;
        return false;
    }

    // ---------------------------------------------------------------- helping the person fix things

    /** Ask Android to switch Bluetooth on (it shows its own "Allow?" box). */
    @PluginMethod
    public void enableBluetooth(PluginCall call) {
        handler.post(() -> {
            BluetoothAdapter adapter = adapter();
            if (adapter == null) {
                call.reject("unsupported", "unsupported");
                return;
            }
            if (adapter.isEnabled()) {
                call.resolve(onObject(true));
                return;
            }
            if (Build.VERSION.SDK_INT >= 31 && getPermissionState("nearby") != PermissionState.GRANTED) {
                requestPermissionForAlias("nearby", call, "afterEnablePermission");
                return;
            }
            askToEnable(call);
        });
    }

    @PermissionCallback
    private void afterEnablePermission(PluginCall call) {
        if (getPermissionState("nearby") != PermissionState.GRANTED) {
            call.reject("permission", "permission");
            return;
        }
        askToEnable(call);
    }

    private void askToEnable(PluginCall call) {
        try {
            startActivityForResult(call, new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), "afterEnable");
        } catch (SecurityException e) {
            call.reject("permission", "permission");
        }
    }

    @ActivityCallback
    private void afterEnable(PluginCall call, ActivityResult result) {
        BluetoothAdapter adapter = adapter();
        boolean on = adapter != null && adapter.isEnabled();
        note(on ? "Bluetooth switched on." : "Bluetooth left off.");
        if (on && "bluetoothOff".equals(problem)) problem = null;
        call.resolve(onObject(on));
    }

    private static JSObject onObject(boolean on) {
        JSObject r = new JSObject();
        r.put("on", on);
        return r;
    }

    /** Open one of Android's settings pages: "bluetooth", "location" or "app" (permissions). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String which = call.getString("which", "app");
        Intent intent;
        if ("bluetooth".equals(which)) intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
        else if ("location".equals(which)) intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        else intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open settings.");
        }
    }

    /** What happened recently, for the compatibility report. */
    @PluginMethod
    public void report(PluginCall call) {
        handler.post(() -> {
            JSObject r = statusObject();
            JSArray lines = new JSArray();
            for (String line : log) lines.put(line);
            r.put("log", lines);
            call.resolve(r);
        });
    }

    // ---------------------------------------------------------------- state and log

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private String rememberedAddress() {
        return prefs().getString("address", null);
    }

    private String rememberedName() {
        return prefs().getString("name", null);
    }

    private void setState(String newState, String newProblem) {
        state = newState;
        problem = newProblem;
        notifyListeners("bluetooth", statusObject());
    }

    private JSObject statusObject() {
        JSObject r = new JSObject();
        r.put("state", state);
        r.put("problem", problem);
        String address = rememberedAddress();
        if (address != null) {
            JSObject piano = new JSObject();
            piano.put("address", address);
            piano.put("name", rememberedName());
            r.put("piano", piano);
        }
        r.put("pairedInSettings", "connectFailed".equals(problem) && wasPairedInSettings());
        return r;
    }

    private void note(String line) {
        String stamp = new SimpleDateFormat("HH:mm:ss", Locale.UK).format(new Date());
        log.addLast(stamp + "  " + line);
        while (log.size() > LOG_LINES) log.removeFirst();
    }

    /**
     * Android may hand over several messages at once, or rely on running status (a note-on with
     * its status byte left off). This splits the bytes into complete messages, one per event.
     */
    private final class Framer extends MidiReceiver {
        private final String deviceId;
        private int status = 0;
        private final int[] data = new int[2];
        private int count = 0;
        private boolean inSysex = false;

        Framer(String deviceId) {
            this.deviceId = deviceId;
        }

        @Override
        public void onSend(byte[] msg, int offset, int length, long timestamp) {
            for (int i = offset; i < offset + length; i++) {
                int b = msg[i] & 0xFF;
                if (b >= 0xF8) continue; // clock, active sensing and other real-time bytes
                if (b == 0xF0) {
                    inSysex = true;
                    continue;
                }
                if (b == 0xF7) {
                    inSysex = false;
                    continue;
                }
                if (b >= 0x80) {
                    inSysex = false;
                    status = b >= 0xF0 ? 0 : b; // system common messages are skipped
                    count = 0;
                    continue;
                }
                if (inSysex || status == 0) continue;
                data[count++] = b;
                if (count == dataLength(status)) {
                    emit(count);
                    count = 0; // running status: the next data bytes reuse this status
                }
            }
        }

        private int dataLength(int status) {
            int kind = status & 0xF0;
            return kind == 0xC0 || kind == 0xD0 ? 1 : 2;
        }

        private void emit(int n) {
            JSArray bytes = new JSArray();
            bytes.put(status);
            for (int i = 0; i < n; i++) bytes.put(data[i]);
            JSObject event = new JSObject();
            event.put("deviceId", deviceId);
            event.put("data", bytes);
            notifyListeners("message", event);
        }
    }
}
