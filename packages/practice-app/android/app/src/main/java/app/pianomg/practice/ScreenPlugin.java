package app.pianomg.practice;

import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The screen, while PianOMG is in front: dimmed to its lowest when the app has gone to sleep (left on the piano with
 * nothing happening), and back to the tablet's own brightness when woken. It never keeps the screen on: the tablet's
 * own timeout still turns it off.
 */
@CapacitorPlugin(name = "Screen")
public class ScreenPlugin extends Plugin {

    @PluginMethod
    public void dim(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams params = getActivity().getWindow().getAttributes();
            params.screenBrightness = on ? 0.01f : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            getActivity().getWindow().setAttributes(params);
            JSObject result = new JSObject();
            result.put("dimmed", on);
            call.resolve(result);
        });
    }
}
