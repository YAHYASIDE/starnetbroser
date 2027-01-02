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

    private static org.json.JSONObject ask(File files, String json) throws Exception {
        return LessonFiles.apply(files, new org.json.JSONObject(json));
    }

    @Test
    public void aLessonFromAnotherPhone_isWrittenOnce_andRemoved() throws Exception {
        File files = Files.createTempDirectory("lessons").toFile();
        assertEquals(0, ask(files, "{do:'list'}").getJSONArray("list").length());
        assertEquals(true, ask(files, "{do:'put',lesson:{id:'l5',name:'تجربة',createdAt:5,steps:[{kind:'tap'}]}}").getBoolean("ok"));
        // one that is here is never written over
        assertEquals(true, ask(files, "{do:'put',lesson:{id:'l5',name:'غيره',steps:[]}}").getBoolean("ok"));
        assertEquals("تجربة", ask(files, "{do:'list'}").getJSONArray("list").getJSONObject(0).getString("name"));
        write(new File(files, LessonFiles.DIR + "/l5/step-1.jpg"), new byte[] {1});
        assertEquals(true, ask(files, "{do:'remove',id:'l5'}").getBoolean("ok"));
        assertEquals(0, new File(files, LessonFiles.DIR).listFiles().length);
    }

    @Test
    public void oneThatCannotBeRead_isStillSaidToBeHere_andOddNamesAreRefused() throws Exception {
        File files = Files.createTempDirectory("lessons").toFile();
        write(new File(files, LessonFiles.DIR + "/l7/lesson.json"), "not json".getBytes(StandardCharsets.UTF_8));
        org.json.JSONObject a = ask(files, "{do:'list'}");
        assertEquals(0, a.getJSONArray("list").length());
        assertEquals("l7", a.getJSONArray("ids").getString(0));
        assertEquals(false, ask(files, "{do:'put',lesson:{id:'../x',steps:[]}}").getBoolean("ok"));
        assertEquals(false, ask(files, "{do:'remove',id:'..'}").getBoolean("ok"));
    }
}
