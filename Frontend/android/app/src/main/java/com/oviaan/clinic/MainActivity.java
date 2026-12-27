package com.oviaan.clinic;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.util.PermissionHelper;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends BridgeActivity {
    private static final int REQ_APP_PERMISSIONS = 1001;
    private static final String CHANNEL_ID = "oviaan_clinic_alerts";
    private final AtomicInteger notifyIdCounter = new AtomicInteger(100);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SafeBridgeWebChromeClient safeWebChromeClient;
    private boolean isStartupPermissionPromptInFlight = false;
    private final Runnable startupPermissionRunnable = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (safeWebChromeClient != null && safeWebChromeClient.isPermissionFlowBusy()) {
                mainHandler.postDelayed(this, 600);
                return;
            }
            requestRequiredRuntimePermissions();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createClinicNotificationChannel();

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            safeWebChromeClient = new SafeBridgeWebChromeClient(this.bridge);
            webView.setWebChromeClient(safeWebChromeClient);
            webView.addJavascriptInterface(new OviaanNotifyBridge(), "OviaanAndroidNotify");
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = (bridge != null) ? bridge.getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        // Defer startup permission prompt until initial WebView/activity launch settles
        mainHandler.postDelayed(startupPermissionRunnable, 1200);
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(startupPermissionRunnable);
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_APP_PERMISSIONS) {
            isStartupPermissionPromptInFlight = false;
            if (safeWebChromeClient != null) {
                safeWebChromeClient.processNextWebPermissionRequest();
            }
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private void requestRequiredRuntimePermissions() {
        if (isStartupPermissionPromptInFlight) {
            return;
        }
        List<String> needed = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            isStartupPermissionPromptInFlight = true;
            ActivityCompat.requestPermissions(
                    this,
                    needed.toArray(new String[0]),
                    REQ_APP_PERMISSIONS
            );
        }
    }

    /**
     * Guards WebView permission requests against duplicate grant/deny calls and
     * overlapping permission dialogs during cold start.
     */
    private class SafeBridgeWebChromeClient extends BridgeWebChromeClient {
        private final ActivityResultLauncher<String[]> safePermissionLauncher;
        private final Set<PermissionRequest> resolvedOrCanceledRequests =
                Collections.newSetFromMap(new IdentityHashMap<>());
        private final Queue<PermissionRequest> pendingWebRequests = new ArrayDeque<>();
        private PermissionRequest activeWebRequest;

        SafeBridgeWebChromeClient(Bridge bridge) {
            super(bridge);
            this.safePermissionLauncher = bridge.registerForActivityResult(
                    new ActivityResultContracts.RequestMultiplePermissions(),
                    this::handleSafePermissionResult
            );
        }

        boolean isPermissionFlowBusy() {
            return activeWebRequest != null || !pendingWebRequests.isEmpty();
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            if (request == null || isFinishing() || isDestroyed()) {
                return;
            }

            List<String> requiredPermissions = getRequiredAndroidPermissions(request);
            if (requiredPermissions.isEmpty()) {
                safeGrant(request);
                return;
            }

            for (String perm : requiredPermissions) {
                if (!PermissionHelper.hasDefinedPermission(MainActivity.this, perm)) {
                    safeDeny(request);
                    return;
                }
            }

            List<String> missingPermissions = getMissingPermissions(requiredPermissions);
            if (missingPermissions.isEmpty()) {
                safeGrant(request);
                return;
            }

            pendingWebRequests.add(request);
            processNextWebPermissionRequest();
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (request == null) {
                return;
            }
            resolvedOrCanceledRequests.add(request);
            pendingWebRequests.remove(request);
            if (activeWebRequest == request) {
                activeWebRequest = null;
            }
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            boolean hasLocationManifestPerm =
                    PermissionHelper.hasDefinedPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION)
                            || PermissionHelper.hasDefinedPermission(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION);
            if (!hasLocationManifestPerm) {
                callback.invoke(origin, false, false);
                return;
            }
            super.onGeolocationPermissionsShowPrompt(origin, callback);
        }

        void processNextWebPermissionRequest() {
            if (activeWebRequest != null || isStartupPermissionPromptInFlight || isFinishing() || isDestroyed()) {
                return;
            }

            while (!pendingWebRequests.isEmpty()) {
                PermissionRequest next = pendingWebRequests.poll();
                if (next == null || resolvedOrCanceledRequests.contains(next)) {
                    continue;
                }

                List<String> missingPermissions = getMissingPermissions(getRequiredAndroidPermissions(next));
                if (missingPermissions.isEmpty()) {
                    safeGrant(next);
                    continue;
                }

                activeWebRequest = next;
                safePermissionLauncher.launch(missingPermissions.toArray(new String[0]));
                return;
            }
        }

        private void handleSafePermissionResult(Map<String, Boolean> results) {
            PermissionRequest current = activeWebRequest;
            activeWebRequest = null;

            if (current != null && !resolvedOrCanceledRequests.contains(current)) {
                boolean allGranted = results != null && !results.isEmpty();
                if (allGranted) {
                    for (Boolean granted : results.values()) {
                        if (!Boolean.TRUE.equals(granted)) {
                            allGranted = false;
                            break;
                        }
                    }
                }
                if (allGranted) {
                    safeGrant(current);
                } else {
                    safeDeny(current);
                }
            }

            processNextWebPermissionRequest();
        }

        private List<String> getRequiredAndroidPermissions(PermissionRequest request) {
            List<String> required = new ArrayList<>();
            List<String> resources = Arrays.asList(request.getResources());
            if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                required.add(Manifest.permission.CAMERA);
            }
            if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                required.add(Manifest.permission.MODIFY_AUDIO_SETTINGS);
                required.add(Manifest.permission.RECORD_AUDIO);
            }
            return required;
        }

        private List<String> getMissingPermissions(List<String> requiredPermissions) {
            List<String> missing = new ArrayList<>();
            for (String perm : requiredPermissions) {
                if (ContextCompat.checkSelfPermission(MainActivity.this, perm)
                        != PackageManager.PERMISSION_GRANTED) {
                    missing.add(perm);
                }
            }
            return missing;
        }

        private void safeGrant(PermissionRequest request) {
            if (request == null || !resolvedOrCanceledRequests.add(request)) {
                return;
            }
            try {
                request.grant(request.getResources());
            } catch (IllegalStateException ignored) {
                // Request was already granted/denied/canceled by WebView
            }
        }

        private void safeDeny(PermissionRequest request) {
            if (request == null || !resolvedOrCanceledRequests.add(request)) {
                return;
            }
            try {
                request.deny();
            } catch (IllegalStateException ignored) {
                // Request was already granted/denied/canceled by WebView
            }
        }
    }

    private void createClinicNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Oviaan Clinic Updates",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Patient registrations, billing, appointments & clinic changes");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        }
    }

    public class OviaanNotifyBridge {
        @JavascriptInterface
        public void showNotification(String title, String message, String category) {
            if (message == null || message.trim().isEmpty()) return;
            if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                            != PackageManager.PERMISSION_GRANTED) {
                return;
            }

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;

            Intent launchIntent = new Intent(MainActivity.this, MainActivity.class);
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                    MainActivity.this,
                    0,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            int iconRes = getApplicationInfo().icon != 0
                    ? getApplicationInfo().icon
                    : android.R.drawable.ic_dialog_info;

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(MainActivity.this, CHANNEL_ID)
                    : new Notification.Builder(MainActivity.this);

            builder.setSmallIcon(iconRes)
                    .setContentTitle(title != null && !title.trim().isEmpty() ? title : "Oviaan Clinic Update")
                    .setContentText(message)
                    .setStyle(new Notification.BigTextStyle().bigText(message))
                    .setAutoCancel(true)
                    .setContentIntent(pendingIntent);

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                builder.setPriority(Notification.PRIORITY_HIGH);
                builder.setDefaults(Notification.DEFAULT_ALL);
            }

            manager.notify(notifyIdCounter.incrementAndGet(), builder.build());
        }
    }
}
