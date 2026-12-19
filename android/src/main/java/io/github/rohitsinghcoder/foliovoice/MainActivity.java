package io.github.rohitsinghcoder.foliovoice;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

public class MainActivity extends LauncherActivity {
    private Uri start;

    @Override protected void onCreate(Bundle state) {
        Intent incoming = getIntent();
        Uri base = Uri.parse(BuildConfig.ORIGIN + "/");
        // The helper may restart the activity in a fresh task for a share.
        // Keep its NEW_TASK bit, and only our validated data, across that hop.
        Intent clean = new Intent(this, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .setFlags(incoming.getFlags() & Intent.FLAG_ACTIVITY_NEW_TASK);
        start = base;
        if (Intent.ACTION_SEND.equals(incoming.getAction())) {
            String url = ShareLink.first(incoming.getCharSequenceExtra(Intent.EXTRA_TEXT));
            if (url != null) {
                start = base.buildUpon().appendPath("share").appendQueryParameter("url", url).build();
                clean.setAction(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT, url).setData(start);
            } else {
                Toast.makeText(this, R.string.no_url, Toast.LENGTH_SHORT).show();
            }
        } else if ((BuildConfig.APPLICATION_ID + ".NEW").equals(incoming.getAction())) {
            start = base.buildUpon().appendQueryParameter("new", "1").build();
            clean.setAction(BuildConfig.APPLICATION_ID + ".NEW").setData(start);
        }
        // A sharing app supplies only text. Never forward its intent, streams,
        // browser selections or permissions to the browser helper.
        setIntent(clean);
        super.onCreate(state);
    }

    @Override protected Uri getLaunchingUrl() { return start; }
}
