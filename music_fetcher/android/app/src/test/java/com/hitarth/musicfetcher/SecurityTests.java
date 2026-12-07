package com.hitarth.musicfetcher;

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
        assertRejectedUrl("https://evil.com/watch?v=dQw4w9WgXcQ", "non-allowlisted domain");
        assertRejectedUrl("https://attacker:secret@youtube.com/watch?v=dQw4w9WgXcQ", "embedded credentials");
    }

    @Test
    public void urlValidation_blocksInjectionCharacters() {
        assertRejectedUrl("https://youtube.com/watch?v=abc;rm -rf /", "shell chars");
        assertRejectedUrl("https://youtube.com/watch?v=abc$(id)", "$ injection");
        assertRejectedUrl("https://youtube.com/watch?v=abc`whoami`", "backtick injection");
    }

    @Test
    public void urlValidation_upgradesHttpToHttpsForAllowedHosts() {
        assertEquals(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                MusicFetcherPlugin.normalizeAndValidateUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ")
        );
        assertEquals("youtube", MusicFetcherPlugin.detectSource("https://youtu.be/dQw4w9WgXcQ"));
    }

    @Test
    public void pathContainment_blocksTraversalAttacks() throws Exception {
        File safeRoot = tempFolder.newFolder("music_fetcher");
        File validFile = new File(safeRoot, "track.mp3");
        File escapedFile = new File(safeRoot, "../secret.txt");
        assertTrue(MusicFetcherPlugin.isInsideDirectory(safeRoot, validFile));
        assertFalse(MusicFetcherPlugin.isInsideDirectory(safeRoot, escapedFile));
    }

    @Test
    public void sanitizeFileName_stripsTraversalAndControlChars() {
        String cleaned = MusicFetcherPlugin.sanitizeFileName("../../evil\u0000name:*?.mp3", "fallback");
        assertFalse(cleaned.contains("/"));
        assertFalse(cleaned.contains("\\"));
        assertFalse(cleaned.contains(".."));
        assertEquals("fallback", MusicFetcherPlugin.sanitizeFileName("...///", "fallback"));
    }
}
