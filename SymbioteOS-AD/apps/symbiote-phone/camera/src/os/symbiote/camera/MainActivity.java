/*
 * Symbiote Retina: photos with the back or front camera, saved to DCIM/Symbiote.
 * Copyright (C) 2026 the SymbioteOS authors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package os.symbiote.camera;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaActionSound;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.provider.MediaStore;
import android.util.Size;
import android.view.Gravity;
import android.view.OrientationEventListener;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import os.symbiote.base.Symbiote;
import os.symbiote.base.SymbioteViews;

public class MainActivity extends Activity {
    private static final int ASK = 2;
    private TextureView view;
    private TextView flashBtn, flipBtn, lastBtn, shutter;
    private CameraDevice cam;
    private CameraCaptureSession session;
    private ImageReader reader;
    private HandlerThread thread;
    private Handler bg;
    private boolean asked;
    private volatile int gen;
    private TextView askedNote;
    private String camId;
    private boolean front;
    private int flash; // 0 off, 1 auto, 2 on
    private int sensor = 90, deviceDeg;
    private Size previewSize = new Size(1440, 1080);
    private OrientationEventListener orient;
    private Uri last;
    private final MediaActionSound sound = new MediaActionSound();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        front = getPreferences(MODE_PRIVATE).getBoolean("front", false);
        flash = getPreferences(MODE_PRIVATE).getInt("flash", 1);
        orient = new OrientationEventListener(this) {
            @Override public void onOrientationChanged(int o) { if (o != ORIENTATION_UNKNOWN) deviceDeg = ((o + 45) / 90 * 90) % 360; }
        };
        sound.load(MediaActionSound.SHUTTER_CLICK);
        build();
    }

    private void build() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Symbiote.VOID);
        LinearLayout col = SymbioteViews.column(this);
        view = new TextureView(this);
        int w = getResources().getDisplayMetrics().widthPixels;
        col.addView(view, SymbioteViews.margins(this, new LinearLayout.LayoutParams(w, w * 4 / 3), 0, 48, 0, 0));
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1));

        LinearLayout bar = SymbioteViews.row(this);
        bar.setGravity(Gravity.CENTER);
        bar.setPadding(Symbiote.dp(this, 24), Symbiote.dp(this, 12), Symbiote.dp(this, 24), Symbiote.dp(this, 28));
        lastBtn = SymbioteViews.text(this, "", 12, Symbiote.MUTED, Symbiote.BODY_BOLD);
        lastBtn.setGravity(Gravity.CENTER);
        lastBtn.setBackground(Symbiote.round(this, Symbiote.RAISED, 14, Symbiote.LINE));
        lastBtn.setContentDescription("Last photo");
        lastBtn.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { openLast(); } });
        bar.addView(lastBtn, new LinearLayout.LayoutParams(Symbiote.dp(this, 56), Symbiote.dp(this, 56)));
        bar.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        shutter = new TextView(this);
        shutter.setBackground(Symbiote.press(this, Symbiote.circle(Symbiote.INK, Symbiote.dp(this, 5), Symbiote.COLONY), Symbiote.COLONY, 999));
        shutter.setContentDescription("Take photo");
        shutter.setClickable(true);
        shutter.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { capture(); } });
        bar.addView(shutter, new LinearLayout.LayoutParams(Symbiote.dp(this, 78), Symbiote.dp(this, 78)));
        bar.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
        flipBtn = SymbioteViews.text(this, "⟲", 26, Symbiote.INK, Symbiote.BODY);
        flipBtn.setGravity(Gravity.CENTER);
        flipBtn.setBackground(Symbiote.press(this, Symbiote.circle(Symbiote.RAISED, Symbiote.dp(this, 1), Symbiote.LINE), Symbiote.COLONY, 999));
        flipBtn.setContentDescription("Switch camera");
        flipBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                front = !front;
                getPreferences(MODE_PRIVATE).edit().putBoolean("front", front).apply();
                closeCamera();
                openCamera();
            }
        });
        bar.addView(flipBtn, new LinearLayout.LayoutParams(Symbiote.dp(this, 56), Symbiote.dp(this, 56)));
        col.addView(bar);
        root.addView(col);

        flashBtn = SymbioteViews.chip(this, "", true, Symbiote.GOLD);
        flashBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                flash = (flash + 1) % 3;
                getPreferences(MODE_PRIVATE).edit().putInt("flash", flash).apply();
                showFlash();
            }
        });
        FrameLayout.LayoutParams fp = new FrameLayout.LayoutParams(SymbioteViews.WRAP, SymbioteViews.WRAP, Gravity.TOP | Gravity.END);
        fp.setMargins(0, Symbiote.dp(this, 4), Symbiote.dp(this, 12), 0);
        root.addView(flashBtn, fp);
        // Shown when the camera permission was turned down for good: a tap opens this app's settings page.
        askedNote = SymbioteViews.text(this, "Camera access is off. Tap here, then Permissions, to allow the camera.", 16, Symbiote.INK, Symbiote.BODY);
        askedNote.setGravity(Gravity.CENTER);
        int ap = Symbiote.dp(this, 20);
        askedNote.setPadding(ap, ap, ap, ap);
        askedNote.setBackground(Symbiote.round(this, Symbiote.GOLD_BLACK, 18, Symbiote.GOLD));
        askedNote.setVisibility(View.GONE);
        askedNote.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null)));
                } catch (Throwable t) { toast("Open Settings, then Apps, to allow the camera"); }
            }
        });
        FrameLayout.LayoutParams np = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        np.leftMargin = np.rightMargin = Symbiote.dp(this, 24);
        root.addView(askedNote, np);
        setContentView(root);
        showFlash();
    }

    private void showFlash() {
        String[] names = {"Flash off", "Flash auto", "Flash on"};
        flashBtn.setText(names[flash]);
        SymbioteViews.styleChip(this, flashBtn, flash != 0, Symbiote.GOLD);
    }

    @Override protected void onResume() {
        super.onResume();
        if (orient.canDetectOrientation()) orient.enable();
        // One camera thread for the life of the screen, so a camera that opens late is still closed properly.
        if (thread == null) {
            thread = new HandlerThread("camera");
            thread.start();
            bg = new Handler(thread.getLooper());
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                || (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED)) {
            // Ask once per visit: after "Don't ask again" Android answers at once, which would loop forever.
            if (asked) { askedNote.setVisibility(View.VISIBLE); return; }
            asked = true;
            requestPermissions(Build.VERSION.SDK_INT < 29 ? new String[]{Manifest.permission.CAMERA, Manifest.permission.WRITE_EXTERNAL_STORAGE}
                    : new String[]{Manifest.permission.CAMERA}, ASK);
            return;
        }
        if (view.isAvailable()) openCamera();
        else view.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
            @Override public void onSurfaceTextureAvailable(SurfaceTexture s, int w, int h) { openCamera(); }
            @Override public void onSurfaceTextureSizeChanged(SurfaceTexture s, int w, int h) {}
            @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture s) { return true; }
            @Override public void onSurfaceTextureUpdated(SurfaceTexture s) {}
        });
    }

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            Toast.makeText(this, "Symbiote Retina needs the camera to take photos", Toast.LENGTH_LONG).show();
        }
    }

    @Override protected void onStop() {
        super.onStop();
        // Leaving the app ends the visit; coming back may ask for the camera once more.
        asked = false;
        askedNote.setVisibility(View.GONE);
    }

    @Override protected void onPause() {
        orient.disable();
        closeCamera();
        super.onPause();
    }

    @Override protected void onDestroy() {
        sound.release();
        if (thread != null) { thread.quitSafely(); thread = null; bg = null; }
        super.onDestroy();
    }

    private void openCamera() {
        if (bg == null || !view.isAvailable()) return;
        CameraManager cm = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
        try {
            camId = null;
            for (String id : cm.getCameraIdList()) {
                Integer f = cm.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING);
                if (f != null && f == (front ? CameraCharacteristics.LENS_FACING_FRONT : CameraCharacteristics.LENS_FACING_BACK)) { camId = id; break; }
            }
            if (camId == null && cm.getCameraIdList().length > 0) camId = cm.getCameraIdList()[0];
            if (camId == null) { Toast.makeText(this, "No camera found", Toast.LENGTH_LONG).show(); return; }
            CameraCharacteristics ch = cm.getCameraCharacteristics(camId);
            Integer so = ch.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensor = so == null ? 90 : so;
            StreamConfigurationMap map = ch.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size jpeg = largest43(map.getOutputSizes(ImageFormat.JPEG), 4000);
            previewSize = largest43(map.getOutputSizes(SurfaceTexture.class), 1920);
            reader = ImageReader.newInstance(jpeg.getWidth(), jpeg.getHeight(), ImageFormat.JPEG, 2);
            reader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override public void onImageAvailable(ImageReader r) { save(r.acquireNextImage()); }
            }, bg);
            Boolean hasFlash = ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            final boolean flashOk = hasFlash != null && hasFlash;
            runOnUiThread(new Runnable() { @Override public void run() { flashBtn.setVisibility(flashOk ? View.VISIBLE : View.GONE); } });
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return;
            askedNote.post(new Runnable() { @Override public void run() { askedNote.setVisibility(View.GONE); } });
            final int g = gen;
            cm.openCamera(camId, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) {
                    // Closed or flipped while it was opening: this camera is no longer wanted.
                    if (g != gen) { d.close(); return; }
                    cam = d;
                    startPreview();
                }
                @Override public void onDisconnected(CameraDevice d) { d.close(); cam = null; }
                @Override public void onError(CameraDevice d, int e) { d.close(); cam = null; toast("The camera stopped working; try again"); }
            }, bg);
        } catch (Throwable t) {
            toast("Couldn't open the camera");
        }
    }

    /** Largest 4:3 size no wider than max (falls back to the largest). */
    static Size largest43(Size[] sizes, int max) {
        Size best = null;
        for (Size s : sizes) {
            boolean four3 = Math.abs(s.getWidth() * 3 - s.getHeight() * 4) <= s.getWidth() / 100;
            if (!four3 || s.getWidth() > max) continue;
            if (best == null || s.getWidth() * s.getHeight() > best.getWidth() * best.getHeight()) best = s;
        }
        if (best != null) return best;
        Size[] copy = sizes.clone();
        Arrays.sort(copy, new java.util.Comparator<Size>() {
            @Override public int compare(Size a, Size b) { return Long.compare((long) b.getWidth() * b.getHeight(), (long) a.getWidth() * a.getHeight()); }
        });
        return copy[0];
    }

    private void startPreview() {
        try {
            SurfaceTexture st = view.getSurfaceTexture();
            st.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
            final Surface surface = new Surface(st);
            cam.createCaptureSession(Arrays.asList(surface, reader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession s) {
                    if (cam == null) return;
                    session = s;
                    try {
                        CaptureRequest.Builder b = cam.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                        b.addTarget(surface);
                        b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                        b.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
                        s.setRepeatingRequest(b.build(), null, bg);
                    } catch (Throwable t) { toast("Couldn't start the preview"); }
                }
                @Override public void onConfigureFailed(CameraCaptureSession s) { toast("Couldn't start the preview"); }
            }, bg);
        } catch (Throwable t) { toast("Couldn't start the preview"); }
    }

    private void capture() {
        if (cam == null || session == null) return;
        try {
            CaptureRequest.Builder b = cam.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            b.addTarget(reader.getSurface());
            b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            b.set(CaptureRequest.CONTROL_AE_MODE, flash == 0 ? CaptureRequest.CONTROL_AE_MODE_ON
                    : flash == 1 ? CaptureRequest.CONTROL_AE_MODE_ON_AUTO_FLASH : CaptureRequest.CONTROL_AE_MODE_ON_ALWAYS_FLASH);
            int rot = front ? (sensor - deviceDeg + 360) % 360 : (sensor + deviceDeg) % 360;
            b.set(CaptureRequest.JPEG_ORIENTATION, rot);
            b.set(CaptureRequest.JPEG_QUALITY, (byte) 95);
            session.capture(b.build(), null, bg);
            sound.play(MediaActionSound.SHUTTER_CLICK);
            shutter.animate().scaleX(0.85f).scaleY(0.85f).setDuration(80).withEndAction(new Runnable() {
                @Override public void run() { shutter.animate().scaleX(1f).scaleY(1f).setDuration(120).start(); }
            }).start();
        } catch (Exception e) {
            // Also covers a session that closed between the tap and the capture.
            toast("Couldn't take the photo");
        }
    }

    private void save(Image img) {
        if (img == null) return;
        try {
            ByteBuffer buf = img.getPlanes()[0].getBuffer();
            byte[] data = new byte[buf.remaining()];
            buf.get(data);
            String name = "IMG_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".jpg";
            Uri uri;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
                v.put("relative_path", "DCIM/Symbiote/");
                v.put("is_pending", 1);
                uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new Exception("insert");
                OutputStream out = getContentResolver().openOutputStream(uri);
                try { out.write(data); } finally { out.close(); }
                ContentValues done = new ContentValues();
                done.put("is_pending", 0);
                getContentResolver().update(uri, done, null, null);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), "Symbiote");
                dir.mkdirs();
                File f = new File(dir, name);
                FileOutputStream out = new FileOutputStream(f);
                try { out.write(data); } finally { out.close(); }
                android.media.MediaScannerConnection.scanFile(this, new String[]{f.getAbsolutePath()}, new String[]{"image/jpeg"}, null);
                uri = null;
            }
            last = uri;
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    lastBtn.setText("Last");
                    lastBtn.setTextColor(Symbiote.COLONY);
                    lastBtn.setBackground(Symbiote.round(MainActivity.this, Symbiote.COLONY_BLACK, 14, Symbiote.COLONY));
                }
            });
        } catch (Throwable t) {
            toast("Couldn't save the photo");
        } finally {
            img.close();
        }
    }

    private void openLast() {
        if (last == null) { toast(Build.VERSION.SDK_INT >= 29 ? "Take a photo first" : "Photos are in DCIM/Symbiote"); return; }
        try { startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(last, "image/jpeg").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); }
        catch (Throwable t) { toast("No gallery app found"); }
    }

    private void closeCamera() {
        gen++;
        try { if (session != null) session.close(); } catch (Throwable ignored) {}
        session = null;
        try { if (cam != null) cam.close(); } catch (Throwable ignored) {}
        cam = null;
        // Close the reader on the camera thread, after any photo it is still saving.
        final ImageReader r = reader;
        reader = null;
        if (r != null) {
            Runnable close = new Runnable() { @Override public void run() { try { r.close(); } catch (Throwable ignored) {} } };
            if (bg != null) bg.post(close); else close.run();
        }
    }

    private void toast(final String s) {
        runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, s, Toast.LENGTH_SHORT).show(); } });
    }
}
