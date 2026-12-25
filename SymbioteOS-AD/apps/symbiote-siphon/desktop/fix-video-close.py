#!/usr/bin/env python3
"""Fixes two bugs in media_kit_video (Linux) that show when a video is closed and something else starts.

1. The app ends: texture_gl_dispose() calls eglDestroyImageKHR() with no EGL display current. libepoxy looks the
   function up on first use, finds no provider without a display, and aborts. eglGetProcAddress() needs no display.
2. The window stops updating: video_output_dispose() makes mpv's context current on the window's thread and does not
   give it back when GTK uses GLX. It now saves and restores GTK's context, as video_output_new() already does.

Usage: fix-video-close.py <pub cache>
"""
import pathlib
import sys

MARK = "// Symbiote: see desktop/fix-video-close.py\n"
FIXES = {
    "texture_gl.cc": [(
        "    eglDestroyImageKHR(egl_display, self->egl_image);\n    self->egl_image = EGL_NO_IMAGE_KHR;\n",
        "    " + MARK + """    PFNEGLDESTROYIMAGEKHRPROC destroy_image =
        (PFNEGLDESTROYIMAGEKHRPROC)eglGetProcAddress("eglDestroyImageKHR");
    if (destroy_image != NULL) {
      destroy_image(egl_display, self->egl_image);
    }
    self->egl_image = EGL_NO_IMAGE_KHR;
""")],
    "video_output.cc": [(
        "    // Save Flutter's current context before cleanup\n",
        "    " + MARK + """    GdkGLContext* gdk_context = gdk_gl_context_get_current();
    if (gdk_context != NULL) {
      g_object_ref(gdk_context);
      gdk_gl_context_clear_current();
    }
    // Save Flutter's current context before cleanup
"""), (
        """        eglMakeCurrent(current_display, flutter_draw_surface, flutter_read_surface, flutter_context);
      }
""",
        """        eglMakeCurrent(current_display, flutter_draw_surface, flutter_read_surface, flutter_context);
      } else if (self->egl_display != EGL_NO_DISPLAY) { """ + MARK + """        eglMakeCurrent(self->egl_display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
      }
"""), (
        "    g_object_unref(self->texture_gl);\n  }\n  // S/W\n",
        """    g_object_unref(self->texture_gl);
    if (gdk_context != NULL) { """ + MARK + """      gdk_gl_context_make_current(gdk_context);
      g_object_unref(gdk_context);
    }
  }
  // S/W
""")],
}

folders = list(pathlib.Path(sys.argv[1]).glob("**/media_kit_video*/linux"))
if not folders:
    sys.exit("media_kit_video was not found in the pub cache")
for folder in folders:
    for name, fixes in FIXES.items():
        file = folder / name
        text = file.read_text()
        for old, new in fixes:
            if new in text:
                continue
            if text.count(old) != 1:
                sys.exit(f"{file} has changed: check whether the fix is still needed")
            text = text.replace(old, new)
        file.write_text(text)
        print("fixed", file)
