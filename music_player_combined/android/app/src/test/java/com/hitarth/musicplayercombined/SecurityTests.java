package com.hitarth.musicplayercombined;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class SecurityTests {

    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    private void assertRejectedUrl(String url, String reason) {
        try {
            MusicFetcherPlugin.normalizeAndValidateUrl(url);
            fail("Expected rejection (" + reason + ") for URL: " + url);
        } catch (IllegalArgumentException expected) {
            // Pass
        }
    }

    @Test
    public void urlValidation_blocksDangerousSchemesAndHosts() {
        assertRejectedUrl("", "empty");
        assertRejectedUrl("file:///etc/passwd", "file scheme");
        assertRejectedUrl("javascript:alert(1)", "javascript scheme");
        assertRejectedUrl("content://com.android.contacts/data", "content scheme");
        assertRejectedUrl("ftp://youtube.com/file.mp3", "ftp scheme");
        assertRejectedUrl("https://evil.com/watch?v=dQw4w9WgXcQ", "non-allowlisted domain");
        assertRejectedUrl("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "subdomain spoof");
        assertRejectedUrl("http://169.254.169.254/latest/meta-data/", "SSRF metadata IP");
        assertRejectedUrl("https://127.0.0.1:8080/watch?v=123", "loopback IP");
        assertRejectedUrl("https://attacker:secret@youtube.com/watch?v=dQw4w9WgXcQ", "embedded credentials");
    }

    @Test
    public void urlValidation_blocksInjectionCharactersAndOversizedUrls() {
        assertRejectedUrl("https://youtube.com/watch?v=abc;rm -rf /", "space/shell chars");
        assertRejectedUrl("https://youtube.com/watch?v=abc$(id)", "$ injection");
        assertRejectedUrl("https://youtube.com/watch?v=abc`whoami`", "backtick injection");
        assertRejectedUrl("https://youtube.com/watch?v=abc\"test", "quote injection");
        assertRejectedUrl("https://youtube.com/watch?v=abc\n--exec", "newline injection");

        StringBuilder longUrl = new StringBuilder("https://youtube.com/watch?v=");
        for (int i = 0; i < 2100; i++) longUrl.append('a');
        assertRejectedUrl(longUrl.toString(), "oversized URL");
    }

    @Test
    public void urlValidation_upgradesHttpToHttpsForAllowedHosts() {
        assertEquals(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                MusicFetcherPlugin.normalizeAndValidateUrl("  http://www.youtube.com/watch?v=dQw4w9WgXcQ  ")
        );
        assertEquals("youtube", MusicFetcherPlugin.detectSource("https://youtu.be/dQw4w9WgXcQ"));
        assertEquals("spotify", MusicFetcherPlugin.detectSource("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"));
    }

    @Test
    public void pathContainment_blocksTraversalAttacks() throws Exception {
        File safeRoot = tempFolder.newFolder("music_library");
        File validFile = new File(safeRoot, "track.mp3");
        File escapedFile = new File(safeRoot, "../secret.txt");
        File siblingFile = new File(tempFolder.getRoot(), "music_library_evil/pwn.mp3");

        assertTrue(MusicFetcherPlugin.isInsideDirectory(safeRoot, validFile));
        assertFalse(MusicFetcherPlugin.isInsideDirectory(safeRoot, escapedFile));
        assertFalse(MusicFetcherPlugin.isInsideDirectory(safeRoot, siblingFile));
        assertFalse(MusicFetcherPlugin.isInsideDirectory(safeRoot, safeRoot));
    }

    @Test
    public void sanitizeFileName_stripsTraversalAndControlChars() {
        String cleaned = MusicFetcherPlugin.sanitizeFileName("../../evil\u0000name:*?.mp3", "fallback");
        assertFalse(cleaned.contains("/"));
        assertFalse(cleaned.contains("\\"));
        assertFalse(cleaned.contains(".."));
        assertFalse(cleaned.contains("\u0000"));
        assertEquals("fallback", MusicFetcherPlugin.sanitizeFileName("...///", "fallback"));
    }
}
