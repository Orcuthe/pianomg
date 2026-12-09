package app.pianomg.practice;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

// Digital pianos (USB and Bluetooth) come from the @pianomg/native-midi plug-in, found by `cap sync`.
// The screen plug-in (dimming while the app sleeps) is the app's own, registered here.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
