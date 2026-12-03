# Extracts game sprites from the illustrations (crop + remove white background).
# Run from the game folder:  powershell -ExecutionPolicy Bypass -File tools\extract_sprites.ps1
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class SpriteCut {
    // erase: list of rects (x,y,w,h) relative to the crop that are forced transparent
    public static void Cut(string src, string dst, int x, int y, int w, int h, int tol, bool removeBg, int[] erase) {
        using (var full = new Bitmap(src))
        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
            using (var g = Graphics.FromImage(bmp)) {
                g.DrawImage(full, new Rectangle(0, 0, w, h), new Rectangle(x, y, w, h), GraphicsUnit.Pixel);
            }
            if (removeBg) Process(bmp, tol, erase);
            bmp.Save(dst, ImageFormat.Png);
        }
    }

    // shrink an image in place so it is at most maxW x maxH (keeps aspect); jpegQuality > 0 saves as JPEG
    public static void Shrink(string path, int maxW, int maxH, long jpegQuality) {
        Bitmap outBmp;
        using (var src = new Bitmap(path)) {
            double s = Math.Min(1.0, Math.Min((double)maxW / src.Width, (double)maxH / src.Height));
            int w = Math.Max(1, (int)Math.Round(src.Width * s)), h = Math.Max(1, (int)Math.Round(src.Height * s));
            outBmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(outBmp)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                g.CompositingMode = System.Drawing.Drawing2D.CompositingMode.SourceCopy;
                using (var wrap = new ImageAttributes()) {
                    wrap.SetWrapMode(System.Drawing.Drawing2D.WrapMode.TileFlipXY);
                    g.DrawImage(src, new Rectangle(0, 0, w, h), 0, 0, src.Width, src.Height, GraphicsUnit.Pixel, wrap);
                }
            }
        }
        using (outBmp) {
            if (jpegQuality > 0) {
                ImageCodecInfo codec = null;
                foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") codec = c;
                var ps = new EncoderParameters(1);
                ps.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, jpegQuality);
                outBmp.Save(path, codec, ps);
            } else outBmp.Save(path, ImageFormat.Png);
        }
    }

    // poly: x0,y0,x1,y1,... in source-image coordinates. Everything outside the polygon is removed,
    // so overlapping figures in a group picture can be separated along a hand-traced outline.
    public static void CutPoly(string src, string dst, int[] poly, int tol) {
        int minX = int.MaxValue, minY = int.MaxValue, maxX = 0, maxY = 0;
        for (int k = 0; k + 1 < poly.Length; k += 2) {
            minX = Math.Min(minX, poly[k]); maxX = Math.Max(maxX, poly[k]);
            minY = Math.Min(minY, poly[k+1]); maxY = Math.Max(maxY, poly[k+1]);
        }
        using (var full = new Bitmap(src)) {
            minX = Math.Max(0, minX); minY = Math.Max(0, minY);
            maxX = Math.Min(full.Width, maxX); maxY = Math.Min(full.Height, maxY);
            int w = maxX - minX, h = maxY - minY;
            var pts = new Point[poly.Length / 2];
            for (int k = 0; k < pts.Length; k++) pts[k] = new Point(poly[2*k] - minX, poly[2*k+1] - minY);
            bool[] outside = new bool[w * h];
            using (var mask = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(mask)) { g.Clear(Color.Black); g.FillPolygon(Brushes.White, pts); }
                var md = mask.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                byte[] mp = new byte[w * h * 4];
                Marshal.Copy(md.Scan0, mp, 0, mp.Length);
                mask.UnlockBits(md);
                for (int i = 0; i < w * h; i++) outside[i] = mp[i*4] < 128;
            }
            using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(bmp)) g.DrawImage(full, new Rectangle(0, 0, w, h), new Rectangle(minX, minY, w, h), GraphicsUnit.Pixel);
                Process(bmp, tol, null, outside);
                bmp.Save(dst, ImageFormat.Png);
            }
        }
    }

    static void Process(Bitmap bmp, int tol, int[] erase) { Process(bmp, tol, erase, null); }

    static void Process(Bitmap bmp, int tol, int[] erase, bool[] pre) {
        int w = bmp.Width, h = bmp.Height;
        var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int n = w * h;
        byte[] px = new byte[n * 4];
        Marshal.Copy(data.Scan0, px, 0, px.Length);

        Func<int, bool> nearWhite = i => {
            int b = px[i*4], gg = px[i*4+1], r = px[i*4+2];
            int mn = Math.Min(r, Math.Min(gg, b)), mx = Math.Max(r, Math.Max(gg, b));
            return mn > 255 - tol && (mx - mn) < (tol >= 60 ? 75 : 40); // high tol also clears pale glow halos
        };

        bool[] bg = new bool[n];
        if (pre != null) for (int i = 0; i < n; i++) if (pre[i]) bg[i] = true;
        if (erase != null) {
            for (int k = 0; k + 3 < erase.Length; k += 4)
                for (int yy = Math.Max(0, erase[k+1]); yy < Math.Min(h, erase[k+1] + erase[k+3]); yy++)
                    for (int xx = Math.Max(0, erase[k]); xx < Math.Min(w, erase[k] + erase[k+2]); xx++)
                        bg[yy*w + xx] = true;
        }
        var q = new Queue<int>();
        for (int i = 0; i < n; i++) if (bg[i]) q.Enqueue(i);
        for (int xx = 0; xx < w; xx++) { Seed(q, bg, xx, nearWhite, w); Seed(q, bg, (h-1)*w + xx, nearWhite, w); }
        for (int yy = 0; yy < h; yy++) { Seed(q, bg, yy*w, nearWhite, w); Seed(q, bg, yy*w + w - 1, nearWhite, w); }
        while (q.Count > 0) {
            int i = q.Dequeue(); int cx = i % w, cy = i / w;
            if (cx > 0) TryAdd(q, bg, i-1, nearWhite);
            if (cx < w-1) TryAdd(q, bg, i+1, nearWhite);
            if (cy > 0) TryAdd(q, bg, i-w, nearWhite);
            if (cy < h-1) TryAdd(q, bg, i+w, nearWhite);
        }
        for (int i = 0; i < n; i++) if (bg[i]) px[i*4+3] = 0;

        // keep the largest connected component (plus big secondary ones)
        int[] label = new int[n];
        var sizes = new List<int>(); sizes.Add(0);
        int cur = 0;
        var st = new Stack<int>();
        for (int i = 0; i < n; i++) {
            if (px[i*4+3] == 0 || label[i] != 0) continue;
            cur++; int size = 0; st.Push(i); label[i] = cur;
            while (st.Count > 0) {
                int p = st.Pop(); size++; int cx = p % w, cy = p / w;
                for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
                    int nx = cx+dx, ny = cy+dy;
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    int np = ny*w + nx;
                    if (px[np*4+3] != 0 && label[np] == 0) { label[np] = cur; st.Push(np); }
                }
            }
            sizes.Add(size);
        }
        int maxS = 0; foreach (var s in sizes) maxS = Math.Max(maxS, s);
        for (int i = 0; i < n; i++) if (label[i] != 0 && sizes[label[i]] < maxS * 0.04) px[i*4+3] = 0;

        // soften edges: opaque pixels touching transparency that are bright become semi-transparent
        byte[] a2 = new byte[n];
        for (int i = 0; i < n; i++) a2[i] = px[i*4+3];
        for (int i = 0; i < n; i++) {
            if (a2[i] == 0) continue;
            int cx = i % w, cy = i / w; bool edge = false;
            if (cx > 0 && a2[i-1] == 0) edge = true; else if (cx < w-1 && a2[i+1] == 0) edge = true;
            else if (cy > 0 && a2[i-w] == 0) edge = true; else if (cy < h-1 && a2[i+w] == 0) edge = true;
            if (!edge) continue;
            int mn = Math.Min(px[i*4], Math.Min(px[i*4+1], px[i*4+2]));
            if (mn > 200) px[i*4+3] = (byte)Math.Max(0, 255 - (mn - 200) * 4);
        }
        Marshal.Copy(px, 0, data.Scan0, px.Length);
        bmp.UnlockBits(data);
    }
    static void Seed(Queue<int> q, bool[] bg, int i, Func<int,bool> nw, int w) { if (!bg[i] && nw(i)) { bg[i] = true; q.Enqueue(i); } }
    static void TryAdd(Queue<int> q, bool[] bg, int i, Func<int,bool> nw) { if (!bg[i] && nw(i)) { bg[i] = true; q.Enqueue(i); } }
}
"@

# Buskila family version: only the four heroes and the title art are cut here.
# Shared art (soldiers, items, backgrounds, logo, icons) was copied from the original game.
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'assets'
New-Item -ItemType Directory -Force $out | Out-Null
$art = Join-Path $root 'source-art\BUSKILAS.jpg'

function Cut($src, $name, $x, $y, $w, $h, $tol = 40, $bg = $true, [int[]]$erase = @()) {
    [SpriteCut]::Cut($src, (Join-Path $out $name), $x, $y, $w, $h, $tol, $bg, $erase)
    Write-Host "  $name"
}
function Shrink($name, $maxW, $maxH, $jpeg = 0) { [SpriteCut]::Shrink((Join-Path $out $name), $maxW, $maxH, $jpeg) }

# heroes (left to right in the art). The kids overlap, so each one is cut along a hand-traced
# polygon (source-image coordinates). Maoz keeps the lion shield in front of him, because the
# part of him behind it isn't in the picture.
function CutPoly($name, [int[]]$poly, $tol = 40) { [SpriteCut]::CutPoly($art, (Join-Path $out $name), $poly, $tol); Write-Host "  $name" }
CutPoly 'hero-eitan.png' @(0,190, 248,190, 248,470, 258,472, 262,512, 350,506, 368,530, 369,700, 360,765, 346,800, 326,826, 299,832, 297,1030, 292,1060, 318,1090, 330,1150, 0,1150)
CutPoly 'hero-maoz.png'  @(250,60, 552,60, 552,240, 545,455, 500,470, 503,640, 478,655, 457,700, 454,760, 459,820, 457,1000, 460,1068, 486,1078, 488,1125, 330,1125, 318,1090, 292,1060, 297,1030, 299,832, 326,826, 276,800, 220,768, 191,700, 191,522, 197,513, 262,512, 258,472, 250,470)
CutPoly 'hero-rani.png'  @(560,460, 600,456, 612,460, 622,500, 628,540, 630,600, 626,648, 660,652, 670,700, 670,1000, 656,1045, 658,1140, 493,1140, 493,1048, 470,1045, 467,1010, 467,800, 463,790, 463,700, 472,662, 503,642, 505,560, 512,515, 530,480)
CutPoly 'hero-yatir.png' @(622,290, 896,290, 896,1130, 660,1130, 660,1050, 671,1000, 671,700, 661,652, 627,648, 631,600, 629,540, 623,500) 62

# whole group (for the title screen)
Cut $art 'group.png' 0 40 896 1120 40

# title art: the whole group in front of the Jerusalem street, with a warm glow
$W = 1280; $H = 960
$title = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($title)
$g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'AntiAlias'
$bgImg = [System.Drawing.Image]::FromFile((Join-Path $out 'bg_street.png'))
$bs = [Math]::Max($W / $bgImg.Width, $H / $bgImg.Height)
$g.DrawImage($bgImg, [int](($W - $bgImg.Width * $bs) / 2), [int](($H - $bgImg.Height * $bs) / 2), [int]($bgImg.Width * $bs), [int]($bgImg.Height * $bs))
$bgImg.Dispose()
$shade = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(110, 15, 12, 40))
$g.FillRectangle($shade, 0, 0, $W, $H)
$glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$glowPath.AddEllipse(140, 40, 1000, 900)
$glow = New-Object System.Drawing.Drawing2D.PathGradientBrush $glowPath
$glow.CenterColor = [System.Drawing.Color]::FromArgb(150, 255, 190, 90)
$glow.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 170, 60))
$g.FillPath($glow, $glowPath)
$grp = [System.Drawing.Image]::FromFile((Join-Path $out 'group.png'))
$gh = 930; $gw = [int]($grp.Width * $gh / $grp.Height)
$g.DrawImage($grp, [int](($W - $gw) / 2), $H - $gh + 20, $gw, $gh)
$grp.Dispose(); $g.Dispose()
$titlePath = Join-Path $out 'title.jpg'
$title.Save($titlePath, [System.Drawing.Imaging.ImageFormat]::Jpeg); $title.Dispose()
Remove-Item (Join-Path $out 'group.png')
Shrink 'title.jpg' 1280 960 84

# shrink heroes for fast loading on phones (still sharp at 2x pixel density)
foreach ($n in 'eitan', 'maoz', 'rani', 'yatir') { Shrink "hero-$n.png" 400 380 }
Write-Host 'done'
