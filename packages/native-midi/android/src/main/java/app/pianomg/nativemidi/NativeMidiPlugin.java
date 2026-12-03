package app.pianomg.nativemidi;

import android.content.Context;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Digital pianos for the app, over android.media.midi (Android 6 and later). The app's WebView has
 * no Web MIDI, so this listens to every connected keyboard and passes each complete MIDI message to
 * the web side as a "message" event. "devices" fires when a keyboard is plugged in or out.
 *
 * Only messages from keyboard to app are handled (notes, pedal and so on); system exclusive and
 * timing messages are dropped.
 */
@CapacitorPlugin(name = "NativeMidi")
public class NativeMidiPlugin extends Plugin {

    private MidiManager manager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<Integer, Opened> opened = new HashMap<>();
    private boolean running = false;

    private static final class Opened {
        final MidiDeviceInfo info;
        final MidiDevice device;
        final List<MidiOutputPort> ports = new ArrayList<>();

        Opened(MidiDeviceInfo info, MidiDevice device) {
            this.info = info;
            this.device = device;
        }
    }

    private final MidiManager.DeviceCallback callback = new MidiManager.DeviceCallback() {
        @Override
        public void onDeviceAdded(MidiDeviceInfo info) {
            open(info);
        }

        @Override
        public void onDeviceRemoved(MidiDeviceInfo info) {
            close(info.getId());
            sendDevices();
        }
    };

    @PluginMethod
    public void start(PluginCall call) {
        if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI)) {
            call.reject("This phone does not support MIDI keyboards.", "unsupported");
            return;
        }
        if (manager == null) manager = (MidiManager) getContext().getSystemService(Context.MIDI_SERVICE);
        if (manager == null) {
            call.reject("This phone does not support MIDI keyboards.", "unsupported");
            return;
        }
        if (!running) {
            running = true;
            manager.registerDeviceCallback(callback, handler);
            for (MidiDeviceInfo info : manager.getDevices()) open(info);
        }
        JSObject result = new JSObject();
        result.put("devices", devicesArray());
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        shutdown();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        shutdown();
    }

    private void shutdown() {
        if (!running) return;
        running = false;
        manager.unregisterDeviceCallback(callback);
        for (Integer id : new ArrayList<>(opened.keySet())) close(id);
    }

    /** Open a keyboard and listen to every port it sends notes on. */
    private void open(MidiDeviceInfo info) {
        if (!running || opened.containsKey(info.getId()) || info.getOutputPortCount() == 0) return;
        manager.openDevice(info, device -> {
            if (device == null) return;
            if (!running || opened.containsKey(info.getId())) {
                closeQuietly(device);
                return;
            }
            Opened entry = new Opened(info, device);
            String deviceId = String.valueOf(info.getId());
            for (int i = 0; i < info.getOutputPortCount(); i++) {
                MidiOutputPort port = device.openOutputPort(i);
                if (port == null) continue;
                port.connect(new Framer(deviceId));
                entry.ports.add(port);
            }
            opened.put(info.getId(), entry);
            sendDevices();
        }, handler);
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
        closeQuietly(entry.device);
    }

    private static void closeQuietly(MidiDevice device) {
        try {
            device.close();
        } catch (IOException ignored) {
        }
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
            String maker = props.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER);
            JSObject d = new JSObject();
            d.put("id", String.valueOf(entry.info.getId()));
            d.put("name", name != null ? name : "MIDI keyboard");
            d.put("manufacturer", maker != null ? maker : "");
            list.put(d);
        }
        return list;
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
