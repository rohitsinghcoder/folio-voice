package io.github.rohitsinghcoder.foliovoice;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

public final class MainActivity extends LauncherActivity {
    private Uri start;

    @Override protected void onCreate(Bundle state) {
        Intent incoming = getIntent();
        Uri base = Uri.parse(BuildConfig.ORIGIN + "/");
        start = base;
        if (Intent.ACTION_SEND.equals(incoming.getAction())) {
            String url = ShareLink.first(incoming.getCharSequenceExtra(Intent.EXTRA_TEXT));
            if (url != null) {
                start = base.buildUpon().appendPath("share").appendQueryParameter("url", url).build();
            } else {
                Toast.makeText(this, R.string.no_url, Toast.LENGTH_SHORT).show();
            }
        } else if ((BuildConfig.APPLICATION_ID + ".NEW").equals(incoming.getAction())) {
            start = base.buildUpon().appendQueryParameter("new", "1").build();
        }
        // A sharing app supplies only text. Never forward its intent, streams,
        // browser selections or permissions to the browser helper.
        setIntent(new Intent(Intent.ACTION_MAIN));
        super.onCreate(state);
    }

    @Override protected Uri getLaunchingUrl() { return start; }
}
