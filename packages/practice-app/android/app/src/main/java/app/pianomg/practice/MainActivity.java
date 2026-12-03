package app.pianomg.practice;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Digital pianos over USB, since the WebView has no Web MIDI.
        registerPlugin(NativeMidiPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
