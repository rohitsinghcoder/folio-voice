package io.github.rohitsinghcoder.foliovoice;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public final class LauncherTest {
    // Run the real activity and Android Browser Helper up to the browser handoff.
    public static class UnderTest extends MainActivity {
        @Override protected boolean shouldLaunchImmediately() { return false; }
    }

    @Test public void normalLaunchDoesNotRestartOrFollowExternalData() {
        Intent launcher = new Intent(Intent.ACTION_MAIN, Uri.parse("https://example.org"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try (var activity = Robolectric.buildActivity(UnderTest.class, launcher).create()) {
            assertFalse(activity.get().isFinishing());
            assertEquals(BuildConfig.ORIGIN + "/", activity.get().getLaunchingUrl().toString());
            assertNull(shadowOf(activity.get()).getNextStartedActivity());
        }
    }

    @Test public void shareSurvivesNewTaskWithoutExtraPermissions() {
        String post = "https://x.com/AnthropicAI/status/2133613460378243115?a=NnymYLahNRzVVF2qlRY&s=20";
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, "Read this " + post)
                .putExtra(Intent.EXTRA_STREAM, Uri.parse("content://example.org/private"))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent retry;
        try (var first = Robolectric.buildActivity(UnderTest.class, send).create()) {
            retry = shadowOf(first.get()).getNextStartedActivity();
            assertNotNull(retry);
            assertFalse(retry.hasExtra(Intent.EXTRA_STREAM));
            assertEquals(Intent.FLAG_ACTIVITY_NEW_TASK, retry.getFlags());
        }
        try (var second = Robolectric.buildActivity(UnderTest.class, retry).create()) {
            assertFalse(second.get().isFinishing());
            assertNull(shadowOf(second.get()).getNextStartedActivity());
            Uri destination = second.get().getLaunchingUrl();
            assertEquals("/share", destination.getPath());
            assertEquals(post, destination.getQueryParameter("url"));
            assertEquals(Uri.parse(BuildConfig.ORIGIN).getHost(), destination.getHost());
        }
    }

    @Test public void newCollectionShortcut() {
        Intent shortcut = new Intent(BuildConfig.APPLICATION_ID + ".NEW")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try (var activity = Robolectric.buildActivity(UnderTest.class, shortcut).create()) {
            assertEquals(BuildConfig.ORIGIN + "/?new=1", activity.get().getLaunchingUrl().toString());
        }
    }

    @Test public void manageDataActivityIsDeclaredInManifest() throws Exception {
        Context app = RuntimeEnvironment.getApplication();
        ComponentName component = new ComponentName(app, ManageDataLauncherActivity.class);
        ActivityInfo info = app.getPackageManager().getActivityInfo(component, PackageManager.GET_META_DATA);
        assertFalse(info.exported);
        assertEquals(BuildConfig.ORIGIN + "/",
                info.metaData.getString("android.support.customtabs.trusted.MANAGE_SPACE_URL"));
        ManageDataLauncherActivity.addSiteSettingsShortcut(app, null);
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                app.getPackageManager().getComponentEnabledSetting(component));
    }
}
