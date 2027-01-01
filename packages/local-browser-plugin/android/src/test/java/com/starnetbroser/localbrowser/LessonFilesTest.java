package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONArray;
import org.junit.Test;

public class LessonFilesTest {

    private static void write(File f, byte[] bytes) throws Exception {
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(bytes);
        }
    }

    @Test
    public void listsNewestFirstAndFindsTheNewAccountLesson() throws Exception {
        File files = Files.createTempDirectory("lessons").toFile();
        File root = new File(files, LessonFiles.DIR);
        write(new File(root, "l1/lesson.json"), "{\"id\":\"l1\",\"name\":\"قديم\",\"createdAt\":1,\"steps\":[]}".getBytes(StandardCharsets.UTF_8));
        write(new File(root, "l2/lesson.json"), "{\"id\":\"l2\",\"name\":\"جديد\",\"createdAt\":2,\"steps\":[{\"kind\":\"tap\",\"label\":\"Next\",\"why\":\"للتالي\",\"image\":\"step-1.jpg\"}]}".getBytes(StandardCharsets.UTF_8));
        write(new File(root, "bad/lesson.json"), "not json".getBytes(StandardCharsets.UTF_8));

        JSONArray list = LessonFiles.list(files);
        assertEquals(2, list.length());
        assertEquals("جديد", list.getJSONObject(0).getString("name"));
        assertEquals("للتالي", list.getJSONObject(0).getJSONArray("steps").getJSONObject(0).getString("why"));

        assertNull(LessonFiles.newAccount(files));
        write(new File(root, "l0/lesson.json"), "{\"id\":\"l0\",\"name\":\"حساب جديد\",\"newAccount\":true,\"createdAt\":0,\"steps\":[]}".getBytes(StandardCharsets.UTF_8));
        assertEquals("l0", LessonFiles.newAccount(files).getString("id"));
    }
}
