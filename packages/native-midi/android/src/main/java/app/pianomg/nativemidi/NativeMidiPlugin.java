package app.pianomg.nativemidi;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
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
import java.util.concurrent.atomic.AtomicLong;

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
    private static final int LOG_LINES = 400;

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
    /** Android has been seen listing our piano with a dead link (some app holding a handle on it). */
    private boolean staleListing = false;
    private ScanCallback activeScan = null;
    private boolean scanIsSearch = false;
    private final Set<String> seenOthers = new HashSet<>();
    /** Pianos heard announcing themselves in this search (as opposed to listed as connected). */
    private final Set<String> heard = new HashSet<>();
    private final Map<String, JSObject> found = new HashMap<>();
    private boolean paused = false;
    private final ArrayDeque<String> log = new ArrayDeque<>();

    // What has come from our Bluetooth piano since it connected, for the Bluetooth check. Written
    // on Android's MIDI thread, read on the main thread.
    private final AtomicLong bleBytes = new AtomicLong();
    private final AtomicLong bleNotes = new AtomicLong();
    private volatile long bleLastAt = 0;
    private long bleConnectedAt = 0;
    private int linkMisses = 0;

    /** How often the watchdog asks Android whether the piano's link is really there. */
    private static final long WATCH_MS = 2000;
    /** After Android opens the piano, how long to wait before asking whether the link is really up (asked twice). */
    private static final long VERIFY_MS = 1500;
    /** How long the app may sit in the background holding the piano before letting it go. */
    private static final long RELEASE_AFTER_MS = 60000;
    /** How long the Bluetooth check listens for the piano advertising itself as free. */
    private static final long CHECK_LISTEN_MS = 5000;
    /** How long to give Android to close the link after forgetting, before asking. */
    private static final long FORGET_SETTLE_MS = 2500;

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

    // ---------------------------------------------------------------- where the sound goes

    private AudioDeviceCallback audioCallback = null;

    /**
     * Where the app's sound is going: the tablet's own speakers, headphones, or something external (a Bluetooth
     * or HDMI speaker). The app boosts very low notes only on the tablet's speakers, which can't play them.
     */
    @PluginMethod
    public void audioOutput(PluginCall call) {
        handler.post(() -> call.resolve(audioOutputObject()));
    }

    private void watchAudioOutput() {
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am == null || audioCallback != null) return;
        audioCallback = new AudioDeviceCallback() {
            @Override
            public void onAudioDevicesAdded(AudioDeviceInfo[] added) {
                // Android may take a moment to move the sound over: ask after it has.
                handler.postDelayed(() -> notifyListeners("audioOutput", audioOutputObject()), 600);
            }

            @Override
            public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) {
                handler.postDelayed(() -> notifyListeners("audioOutput", audioOutputObject()), 600);
            }
        };
        am.registerAudioDeviceCallback(audioCallback, handler);
    }

    private JSObject audioOutputObject() {
        JSObject r = new JSObject();
        r.put("route", "unknown");
        r.put("type", "unknown");
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return r;
        AudioDeviceInfo device = null;
        if (Build.VERSION.SDK_INT >= 33) {
            // Android 13 and later say exactly where music is going.
            try {
                AudioAttributes music = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
                List<AudioDeviceInfo> to = am.getAudioDevicesForAttributes(music);
                if (to != null && !to.isEmpty()) device = to.get(0);
            } catch (RuntimeException ignored) {
            }
        }
        if (device == null) device = likelyOutput(am.getDevices(AudioManager.GET_DEVICES_OUTPUTS));
        if (device == null) return r;
        CharSequence product = device.getProductName();
        String name = product != null ? product.toString() : "";
        int t = device.getType();
        String type;
        String route;
        if (t == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER || t == 24 /* TYPE_BUILTIN_SPEAKER_SAFE */) {
            type = "builtin";
            route = "speaker";
        } else if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) {
            type = "wired";
            route = "headphones";
        } else if (t == 22 /* TYPE_USB_HEADSET */) {
            type = "usb";
            route = "headphones";
        } else if (t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_ACCESSORY) {
            type = "usb";
            route = "external";
        } else if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
            type = "bluetooth";
            route = bluetoothKind(device);
        } else if (t == 26 /* TYPE_BLE_HEADSET */) {
            type = "bluetooth";
            route = "headphones";
        } else if (t == 27 /* TYPE_BLE_SPEAKER */ || t == 30 /* TYPE_BLE_BROADCAST */) {
            type = "bluetooth";
            route = "external";
        } else if (t == AudioDeviceInfo.TYPE_HDMI || t == AudioDeviceInfo.TYPE_HDMI_ARC || t == AudioDeviceInfo.TYPE_LINE_ANALOG || t == AudioDeviceInfo.TYPE_LINE_DIGITAL) {
            type = "line";
            route = "external";
        } else {
            type = "other";
            route = "external";
        }
        r.put("route", route);
        r.put("type", type);
        r.put("name", name);
        return r;
    }

    /** Before Android 13: music goes to Bluetooth, then headphones, then USB, if any is there; else the speakers. */
    private static AudioDeviceInfo likelyOutput(AudioDeviceInfo[] devices) {
        int[][] order = {
            { AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, 26, 27 },
            { AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES },
            { 22, AudioDeviceInfo.TYPE_USB_DEVICE },
            { AudioDeviceInfo.TYPE_HDMI },
            { AudioDeviceInfo.TYPE_BUILTIN_SPEAKER },
        };
        for (int[] types : order) {
            for (AudioDeviceInfo d : devices) {
                for (int t : types) if (d.getType() == t) return d;
            }
        }
        return null;
    }

    /** A Bluetooth audio device's own word for what it is: headphones, a speaker, or not said. */
    private String bluetoothKind(AudioDeviceInfo device) {
        if (Build.VERSION.SDK_INT < 28) return "external";
        try {
            BluetoothAdapter adapter = adapter();
            if (adapter == null) return "external";
            BluetoothClass cls = adapter.getRemoteDevice(device.getAddress()).getBluetoothClass();
            if (cls == null) return "external";
            switch (cls.getDeviceClass()) {
                case BluetoothClass.Device.AUDIO_VIDEO_HEADPHONES:
                case BluetoothClass.Device.AUDIO_VIDEO_WEARABLE_HEADSET:
                case BluetoothClass.Device.AUDIO_VIDEO_HANDSFREE:
                    return "headphones";
                default:
                    return "external";
            }
        } catch (SecurityException | IllegalArgumentException e) {
            return "external";
        }
    }

    @Override
    public void load() {
        watchAudioOutput();
        String saved = prefs().getString("log", null);
        if (saved != null && !saved.isEmpty()) for (String line : saved.split("\n")) log.addLast(line);
        while (log.size() > LOG_LINES) log.removeFirst();
        note("———");
        note("Started on \"" + tabletName() + "\", " + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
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
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am != null && audioCallback != null) am.unregisterAudioDeviceCallback(audioCallback);
        audioCallback = null;
        shutdown();
        stopScan();
        if (bleDevice != null) closeQuietly(bleDevice);
        bleDevice = null;
    }

    @Override
    protected void handleOnPause() {
        note("App paused" + (screenOn() ? "." : " (screen off)."));
        // Android throttles searches in the background; stop and pick up again on return.
        paused = true;
        // Let another tablet have the piano if this one is left in the background.
        handler.removeCallbacks(releaseInBackground);
        if (bleDevice != null) handler.postDelayed(releaseInBackground, RELEASE_AFTER_MS);
        if (activeScan != null) {
            boolean search = scanIsSearch;
            stopScan();
            if (search) setState("off", null);
        }
    }

    @Override
    protected void handleOnResume() {
        note("App back" + (bleDevice != null ? " (still holding the piano)." : "."));
        paused = false;
        handler.removeCallbacks(releaseInBackground);
        if (running && bleDevice == null && rememberedAddress() != null && !"connecting".equals(state)) waitForPiano();
    }

    /**
     * Left (another app, the home screen) or the screen switched off: let the piano go at once, so another
     * tablet can have it, and pick it up again on return. A timer can't do this: timers don't run while the
     * tablet sleeps, so a tablet left in standby used to hold the piano indefinitely.
     */
    @Override
    protected void handleOnStop() {
        note("App left" + (screenOn() ? "." : " (screen off)."));
        handler.removeCallbacks(releaseInBackground);
        if (bleDevice == null && connectingAddress == null) return;
        note("Letting the piano go while away, so another tablet can use it; it reconnects on return.");
        disconnectPiano();
        stopScan();
        setState("off", null);
    }

    private boolean screenOn() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm == null || pm.isInteractive();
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
            // Our piano, connected by another app (PianOMG or KeyQuest): share it.
            if (address != null && address.equals(rememberedAddress()) && bleDevice == null && !released()) adoptShared(address);
            // Any other Bluetooth piano is left alone. Listening to it would hold its link open, so
            // it could never be forgotten, or freed for another tablet. Choose it in a search to use it.
            return;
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
            port.connect(new Framer(deviceId, ours));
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
            // Our piano is only listed once its link is confirmed, so the app never says "connected" too soon.
            if (entry.ours && !"connected".equals(state)) continue;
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
        // Only those Android says are really linked now: its MIDI list can lag behind.
        heard.clear();
        for (MidiDeviceInfo info : manager.getDevices()) {
            String address = info.getType() == MidiDeviceInfo.TYPE_BLUETOOTH ? bluetoothAddress(info) : null;
            if (address == null || found.containsKey(address)) continue;
            String link = linkState(address);
            if ("disconnected".equals(link)) {
                note("Android still lists a piano (…" + tail(address) + ") whose link has closed; not offering it.");
                continue;
            }
            String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
            boolean ours = bleDevice != null && bleDevice.getInfo().getId() == info.getId();
            JSObject piano = new JSObject();
            piano.put("address", address);
            piano.put("name", name != null && !name.isEmpty() ? name : "Bluetooth piano");
            piano.put("signal", 0);
            piano.put("connected", true);
            piano.put("heldBy", ours ? "thisApp" : "anotherApp");
            found.put(address, piano);
            note("Already connected on this tablet (" + (ours ? "by this app" : "by another app") + "): " + piano.getString("name") + ". It won't announce itself while connected.");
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
        note("Search finished: " + found.size() + " piano(s) (" + heard.size() + " heard announcing themselves), " + seenOthers.size() + " other Bluetooth device(s).");
        finishSearch();
    };

    private void finishSearch() {
        JSObject r = new JSObject();
        r.put("pianos", found.size());
        r.put("heard", heard.size());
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
            prefs().edit().putString("address", address).putString("name", name).remove("released").apply();
            note("Remembering " + name + ".");
            failedConnects = 0;
            if (bleDevice != null) setState("connected", null);
            else connect(address);
            call.resolve();
        });
    }

    /**
     * Forget the piano: let go of every hold this app has on it, forget its address, then (after a
     * moment for Android to catch up) say whether the link really closed. If another app on the
     * tablet still holds the piano, Android keeps it connected, and only closing that app frees it.
     */
    @PluginMethod
    public void forgetBluetoothPiano(PluginCall call) {
        handler.post(() -> {
            String address = rememberedAddress();
            String name = rememberedName();
            handler.removeCallbacks(searchTimeout);
            stopScan();
            releaseHolds(address);
            prefs().edit().clear().apply();
            note("Forgot " + (name != null ? name : "the Bluetooth piano") + ".");
            setState("off", null);
            if (address == null) {
                call.resolve(forgetResult(true, false, "unknown"));
                return;
            }
            resolveAfterSettling(call, address);
        });
    }

    /**
     * Let go of the piano for another tablet: close every hold on it, and don't reconnect by itself
     * (even if it's heard again, or the app is reopened) until "Connect" is tapped. The piano is
     * still remembered. Then, as for forgetting, say whether its link really closed.
     */
    @PluginMethod
    public void releasePiano(PluginCall call) {
        handler.post(() -> {
            String address = rememberedAddress();
            handler.removeCallbacks(searchTimeout);
            handler.removeCallbacks(releaseInBackground);
            stopScan();
            prefs().edit().putBoolean("released", true).apply();
            releaseHolds(address);
            note("Let go of " + (rememberedName() != null ? rememberedName() : "the piano") + " for another tablet; it won't reconnect until Connect is tapped.");
            setState("off", null);
            if (address == null) {
                call.resolve(forgetResult(true, false, "unknown"));
                return;
            }
            resolveAfterSettling(call, address);
        });
    }

    private boolean released() {
        return prefs().getBoolean("released", false);
    }

    /** Ready to connect again: "Connect", "Reconnect" or choosing a piano clears a let-go. */
    private void unrelease() {
        if (released()) {
            prefs().edit().remove("released").apply();
            note("Connecting again after letting go.");
        }
    }

    /** Close this app's every hold on the piano with this address. */
    private void releaseHolds(String address) {
        disconnectPiano();
        if (address == null) return;
        for (Opened entry : new ArrayList<>(opened.values())) {
            if (!address.equals(bluetoothAddress(entry.info))) continue;
            opened.remove(entry.info.getId());
            for (MidiOutputPort port : entry.ports) {
                try {
                    port.close();
                } catch (IOException ignored) {
                }
            }
            closeQuietly(entry.device);
        }
        sendDevices();
    }

    /** After a moment for Android to close the link, ask whether it closed, and answer the call. */
    private void resolveAfterSettling(PluginCall call, String address) {
        handler.postDelayed(() -> {
            String link = linkState(address);
            boolean listed = ensureManager() && sharedPiano(address) != null;
            boolean released = !"connected".equals(link) && !listed;
            note(released
                ? "The piano's link has closed: it's free for any tablet."
                : "Android still has the piano connected (link " + link + (listed ? ", listed for MIDI" : "") + "): another app on this tablet must be holding it.");
            call.resolve(forgetResult(released, listed, link));
        }, FORGET_SETTLE_MS);
    }

    private static JSObject forgetResult(boolean released, boolean listed, String link) {
        JSObject r = new JSObject();
        r.put("released", released);
        r.put("listed", listed);
        r.put("link", link);
        return r;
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
            unrelease();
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
        // Let go for another tablet: wait for "Connect" rather than taking it back the moment it's free.
        if (released() && bleDevice == null) {
            setState("off", null);
            return;
        }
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
            if (!retrying()) setState("waiting", null);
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
        announceConnecting();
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
                startedWatching();
                note("Android opened the piano in " + (System.currentTimeMillis() - started) / 100 / 10.0 + " s; checking the link…");
                attachBle();
                sayHello(midiDevice);
                verifyLink(midiDevice, address, 0);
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
        // Android can go on listing a piano whose link has died, for as long as any app holds a handle on
        // it. Sharing that dead listing is what kept a tablet failing for good on 7 December (two apps, each
        // re-sharing the other's dead handle). So only share a link Android says is really up; otherwise
        // connect afresh.
        String link = linkState(address);
        if (!"connected".equals(link) && !"unknown".equals(link)) {
            staleListing = true;
            note("Android lists " + rememberedName() + " for MIDI but its link is " + link + ": not sharing it; connecting afresh.");
            return false;
        }
        stopScan();
        connectingAddress = address;
        announceConnecting();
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
            startedWatching();
            note("Sharing " + rememberedName() + ", already connected through another app; checking the link…");
            attachBle();
            sayHello(midiDevice);
            verifyLink(midiDevice, address, 0);
        }, handler);
        return true;
    }

    /**
     * Android handing over the piano doesn't mean the link is up: on 7 December a tablet showed "connected"
     * while Android said the link had gone and nothing ever arrived. So "connected" waits until Android
     * confirms the link (asked twice, 1.5 s apart). If it never comes up, it counts as a failed connection:
     * tried again by itself once, then the person is told what to do.
     */
    private void verifyLink(MidiDevice device, String address, int attempt) {
        handler.postDelayed(() -> {
            if (bleDevice != device) return; // let go or replaced meanwhile
            String link = linkState(address);
            long bytes = bleBytes.get();
            if ("connected".equals(link) || "unknown".equals(link)) {
                failedConnects = 0;
                staleListing = false;
                note("Link confirmed by Android (" + link + ")" + (bytes > 0 ? "; the piano answered (" + bytes + " bytes)." : "; no answer to hello yet (some pianos never answer)."));
                setState("connected", null);
                sendDevices();
                return;
            }
            if (attempt == 0) {
                note("Link not up yet (" + link + "); asking again.");
                verifyLink(device, address, 1);
                return;
            }
            note("Android says the link is " + link + " " + VERIFY_MS * 2 / 100 / 10.0 + " s after opening: not really connected.");
            disconnectPiano();
            connectFailed("The link dropped as soon as it opened (another tablet may still have had the piano).");
        }, VERIFY_MS);
    }

    /** Ask the piano who it is (a MIDI identity request). An answer shows the link works both ways; no answer proves nothing. */
    private void sayHello(MidiDevice device) {
        if (device.getInfo().getInputPortCount() == 0) return;
        MidiInputPort in = null;
        try {
            in = device.openInputPort(0);
            if (in == null) return;
            byte[] hello = { (byte) 0xF0, 0x7E, 0x7F, 0x06, 0x01, (byte) 0xF7 };
            in.send(hello, 0, hello.length);
        } catch (IOException | RuntimeException e) {
            note("Couldn't say hello to the piano: " + e.getMessage());
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {
                }
            }
        }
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
        // Keep trying, but after a few failures say what usually fixes it, and try less often: every 2 s at
        // first, then 5, 10, up to 30 s.
        if (retrying()) {
            boolean stale = staleListing && ensureManager() && rememberedAddress() != null && sharedPiano(rememberedAddress()) != null;
            if (stale) note("Android still lists the piano with a dead link: another app on this tablet is holding on to it.");
            else if (wasPairedInSettings()) note("The piano is also paired in the tablet's Bluetooth settings.");
            setState("waiting", stale ? "heldElsewhere" : "connectFailed");
        }
        long wait = failedConnects < 2 ? 2000 : Math.min(30000, 5000L * (failedConnects - 1));
        handler.postDelayed(this::waitForPiano, wait);
    }

    /** Two failures or more: keep retrying quietly, leaving the help on screen rather than flashing "connecting". */
    private boolean retrying() {
        return failedConnects >= 2;
    }

    private void announceConnecting() {
        if (!retrying()) setState("connecting", null);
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
        handler.removeCallbacks(watchdog);
        connectingAddress = null;
        handler.removeCallbacks(connectTimeout);
        if (bleDevice == null) return;
        close(bleDevice.getInfo().getId());
        closeQuietly(bleDevice);
        bleDevice = null;
        sendDevices();
    }

    // ---------------------------------------------------------------- watching the link

    /** A new connection: count from zero, and start checking it's really there. */
    private void startedWatching() {
        bleBytes.set(0);
        bleNotes.set(0);
        bleLastAt = 0;
        bleConnectedAt = System.currentTimeMillis();
        linkMisses = 0;
        handler.removeCallbacks(watchdog);
        handler.postDelayed(watchdog, WATCH_MS);
    }

    /**
     * Android doesn't always report a Bluetooth piano going (taken by another tablet, say), which
     * left the app saying "connected" with nothing arriving. So ask Android about the link itself
     * every few seconds; two "disconnected" answers in a row and the piano is treated as lost.
     */
    private final Runnable watchdog = new Runnable() {
        @Override
        public void run() {
            if (bleDevice == null) return;
            String address = bluetoothAddress(bleDevice.getInfo());
            if (address == null) address = rememberedAddress();
            String link = address != null ? linkState(address) : "unknown";
            if ("disconnected".equals(link)) linkMisses++;
            else linkMisses = 0;
            if (linkMisses >= 2) {
                note("Android says the link to the piano has gone, though it wasn't reported. Reconnecting.");
                linkMisses = 0;
                disconnectPiano();
                lostPiano();
                return;
            }
            handler.postDelayed(this, WATCH_MS);
        }
    };

    /** The piano's Bluetooth link as Android sees it, whichever app holds it. */
    private String linkState(String address) {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = adapter();
        if (bm == null || adapter == null || !adapter.isEnabled()) return "unknown";
        try {
            int st = bm.getConnectionState(adapter.getRemoteDevice(address), BluetoothProfile.GATT);
            if (st == BluetoothProfile.STATE_CONNECTED) return "connected";
            if (st == BluetoothProfile.STATE_CONNECTING) return "connecting";
            if (st == BluetoothProfile.STATE_DISCONNECTING) return "disconnecting";
            return "disconnected";
        } catch (SecurityException | IllegalArgumentException e) {
            return "unknown";
        }
    }

    private final Runnable releaseInBackground = () -> {
        if (!paused || bleDevice == null) return;
        note("Let the piano go after a minute in the background, so another tablet can use it.");
        disconnectPiano();
        setState("off", null);
    };

    /** The tablet's own name, as set in its settings, so tablets in one house can be told apart. */
    private String tabletName() {
        String name = null;
        try {
            name = Settings.Global.getString(getContext().getContentResolver(), Settings.Global.DEVICE_NAME);
        } catch (Exception ignored) {
        }
        if (name == null || name.isEmpty()) {
            try {
                BluetoothAdapter adapter = adapter();
                if (adapter != null) name = adapter.getName();
            } catch (SecurityException ignored) {
            }
        }
        return name != null && !name.isEmpty() ? name : Build.MODEL;
    }

    /**
     * The Bluetooth check: what the app thinks, what Android says about the link, what has
     * arrived from the piano, and (when this tablet isn't linked) whether the piano is
     * advertising itself as free. Takes up to five seconds.
     */
    @PluginMethod
    public void checkPiano(PluginCall call) {
        handler.post(() -> {
            JSObject r = new JSObject();
            BluetoothAdapter adapter = adapter();
            r.put("tablet", tabletName());
            r.put("maker", Build.MANUFACTURER);
            r.put("model", Build.MODEL);
            r.put("android", Build.VERSION.RELEASE);
            String app;
            try {
                app = getContext().getApplicationInfo().loadLabel(getContext().getPackageManager()).toString();
            } catch (Exception e) {
                app = getContext().getPackageName();
            }
            r.put("app", app);
            r.put("bluetoothOn", adapter != null && adapter.isEnabled());
            r.put("blocker", blocker());
            r.put("state", state);
            r.put("problem", problem);
            r.put("inBackground", paused);
            r.put("released", released());
            String address = rememberedAddress();
            if (address != null) {
                JSObject piano = new JSObject();
                piano.put("address", address);
                piano.put("name", rememberedName());
                r.put("piano", piano);
            }
            r.put("holding", bleDevice != null);
            r.put("listed", address != null && ensureManager() && sharedPiano(address) != null);
            r.put("link", address != null ? linkState(address) : "unknown");
            int ports = 0;
            if (bleDevice != null) {
                Opened entry = opened.get(bleDevice.getInfo().getId());
                if (entry != null) ports = entry.ports.size();
            }
            r.put("ports", ports);
            long nowMs = System.currentTimeMillis();
            r.put("connectedSeconds", bleDevice != null && bleConnectedAt > 0 ? (nowMs - bleConnectedAt) / 1000 : -1);
            r.put("bytes", bleBytes.get());
            r.put("notes", bleNotes.get());
            r.put("lastMessageSecondsAgo", bleLastAt > 0 ? (nowMs - bleLastAt) / 1000 : -1);
            r.put("pairedInSettings", wasPairedInSettings());
            int others = 0;
            if (ensureManager()) {
                for (MidiDeviceInfo info : manager.getDevices()) {
                    if (info.getType() != MidiDeviceInfo.TYPE_BLUETOOTH) continue;
                    String a = bluetoothAddress(info);
                    if (a == null || !a.equals(address)) others++;
                }
            }
            r.put("otherBluetoothMidi", others);
            note("Bluetooth check: app " + state + ", link " + r.getString("link") + ", " + bleNotes.get() + " notes since connecting.");

            // A piano linked to nothing advertises itself; a linked one goes quiet. If this tablet
            // isn't linked, listen briefly: heard means it's on and free, silence means it's off,
            // out of range, or taken by another tablet or phone.
            boolean listen = address != null && !"connected".equals(r.getString("link")) && blocker() == null;
            BluetoothLeScanner scanner = listen ? adapter.getBluetoothLeScanner() : null;
            if (scanner == null) {
                call.resolve(r);
                return;
            }
            final boolean[] done = { false };
            final ScanCallback[] holder = new ScanCallback[1];
            Runnable finish = () -> {
                if (done[0]) return;
                done[0] = true;
                try {
                    scanner.stopScan(holder[0]);
                } catch (SecurityException | IllegalStateException ignored) {
                }
                if (!r.has("advertising")) r.put("advertising", false);
                call.resolve(r);
            };
            holder[0] = new ScanCallback() {
                @Override
                public void onScanResult(int callbackType, ScanResult result) {
                    handler.post(() -> {
                        if (done[0]) return;
                        r.put("advertising", true);
                        r.put("signal", result.getRssi());
                        finish.run();
                    });
                }

                @Override
                public void onScanFailed(int errorCode) {
                    handler.post(() -> {
                        r.put("listenFailed", errorCode);
                        finish.run();
                    });
                }
            };
            try {
                scanner.startScan(
                    Collections.singletonList(new ScanFilter.Builder().setDeviceAddress(address).build()),
                    new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),
                    holder[0]);
            } catch (SecurityException e) {
                call.resolve(r);
                return;
            }
            handler.postDelayed(finish, CHECK_LISTEN_MS);
        });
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
        if (heard.contains(address)) return;
        heard.add(address);
        JSObject listed = found.get(address);
        if (listed != null) {
            // Listed as connected, yet announcing itself: it's free after all. Offer it as found.
            listed.put("connected", false);
            listed.remove("heldBy");
            listed.put("signal", result.getRssi());
            note("Heard " + listed.getString("name") + " announcing itself, so it's free.");
            notifyListeners("found", listed);
            return;
        }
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

    private static String tail(String address) {
        return address.length() > 5 ? address.substring(address.length() - 5) : address;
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

    /** Hand some text to Android's share sheet (email, messages and so on): for sending the Bluetooth log. */
    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "PianOMG Bluetooth log");
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, title);
        send.putExtra(Intent.EXTRA_TEXT, text);
        Intent chooser = Intent.createChooser(send, title);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the share sheet.");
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
        r.put("released", released());
        return r;
    }

    private void note(String line) {
        String stamp = new SimpleDateFormat("d MMM HH:mm:ss", Locale.UK).format(new Date());
        log.addLast(stamp + "  " + line);
        while (log.size() > LOG_LINES) log.removeFirst();
        // Kept between runs, so a log shared later still shows what happened earlier (standby, other tablets).
        prefs().edit().putString("log", String.join("\n", log)).apply();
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
        private final boolean ours;

        Framer(String deviceId, boolean ours) {
            this.deviceId = deviceId;
            this.ours = ours;
        }

        @Override
        public void onSend(byte[] msg, int offset, int length, long timestamp) {
            if (ours) {
                // Anything at all, even the piano's "still here" pings, shows the link is alive.
                bleBytes.addAndGet(length);
                bleLastAt = System.currentTimeMillis();
            }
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
            if (ours && (status & 0xF0) == 0x90 && n == 2 && data[1] > 0) bleNotes.incrementAndGet();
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
