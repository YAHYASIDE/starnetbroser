package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertArrayEquals;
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
    public void listsNewestFirstAndReadsOnlySafePictures() throws Exception {
        File files = Files.createTempDirectory("lessons").toFile();
        File root = new File(files, LessonFiles.DIR);
        write(new File(root, "l1/lesson.json"), "{\"id\":\"l1\",\"name\":\"قديم\",\"createdAt\":1,\"steps\":[]}".getBytes(StandardCharsets.UTF_8));
        write(new File(root, "l2/lesson.json"), "{\"id\":\"l2\",\"name\":\"جديد\",\"createdAt\":2,\"steps\":[{\"kind\":\"tap\",\"label\":\"Next\",\"why\":\"للتالي\",\"image\":\"step-1.jpg\"}]}".getBytes(StandardCharsets.UTF_8));
        write(new File(root, "bad/lesson.json"), "not json".getBytes(StandardCharsets.UTF_8));
        write(new File(root, "l2/step-1.jpg"), new byte[] {1, 2, 3});

        JSONArray list = LessonFiles.list(files);
        assertEquals(2, list.length());
        assertEquals("جديد", list.getJSONObject(0).getString("name"));
        assertEquals("للتالي", list.getJSONObject(0).getJSONArray("steps").getJSONObject(0).getString("why"));

        assertArrayEquals(new byte[] {1, 2, 3}, LessonFiles.picture(files, "l2", "step-1.jpg"));
        assertNull(LessonFiles.picture(files, "l2", "../../l1/lesson.json"));
        assertNull(LessonFiles.picture(files, "../l2", "step-1.jpg"));
        assertNull(LessonFiles.picture(files, "l2", "step-9.jpg"));
    }
}
