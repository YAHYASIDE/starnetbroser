package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 📝 The taught tap is found by its words; the secret number is never taught. */
public class RecipeEyesTest {
    private static PhoneEyes.Node node(String text, boolean press, int top, PhoneEyes.Node... kids) {
        PhoneEyes.Node n = new PhoneEyes.Node();
        n.text = text;
        n.press = press;
        n.left = 0;
        n.right = 300;
        n.top = top;
        n.bottom = top + 50;
        for (PhoneEyes.Node k : kids) n.kids.add(k);
        return n;
    }

    private static PhoneEyes.Node page(PhoneEyes.Node... kids) {
        PhoneEyes.Node p = node("", false, 0, kids);
        p.right = 720;
        p.bottom = 1500;
        return p;
    }

    private static PhoneEyes.Node find(PhoneEyes.Node page, String text) {
        return RecipeEyes.find(page, text, "", "", -1, -1);
    }

    @Test
    public void wholeWordsBeforeAPart() {
        PhoneEyes.Node details = node("Card details", true, 100);
        PhoneEyes.Node card = node("Card", true, 300);
        assertSame(card, find(page(details, card), "Card"));
        assertSame(details, find(page(details), "details"));
        assertNull(find(page(details, node("Card limits", true, 200)), "Card"));
        assertNull(find(page(details), "Freeze"));
    }

    @Test
    public void aRowIsItsWords() {
        PhoneEyes.Node row = node("", true, 100, node("Virtual card", false, 100), node("12.40 USD", false, 120));
        // the phone joins a row's words with spaces, and the balance is another one today
        assertSame(row, find(page(row), "Virtual card 12.40 USD"));
        assertSame(row, find(page(row), "Virtual card 9.05 USD"));
        assertSame(row, find(page(row), "Virtual card"));
        PhoneEyes.Node bare = node("Cards", false, 400);
        assertSame(bare, find(page(row, bare), "Cards"));
    }

    @Test
    public void ofTwoTheOneWhereHePressed() {
        PhoneEyes.Node a = node("Freeze", true, 100);
        PhoneEyes.Node b = node("Freeze", true, 900);
        assertSame(b, RecipeEyes.find(page(a, b), "Freeze", "", "", 150, 880));
    }

    @Test
    public void aWordlessOneByItsNameThenItsPlace() {
        PhoneEyes.Node icon = node("", true, 100);
        icon.id = "menu";
        PhoneEyes.Node other = node("", true, 600);
        assertSame(icon, RecipeEyes.find(page(icon, other), "", "", "menu", 100, 620));
        assertSame(other, RecipeEyes.find(page(icon, other), "", "", "", 100, 620));
        assertNull(RecipeEyes.find(page(icon, other), "", "", "", 100, 1200));
        // one with words is never pressed by its place alone
        assertNull(RecipeEyes.find(page(other), "Freeze", "", "", 100, 620));
    }

    private static PhoneEyes.Node keys() {
        PhoneEyes.Node p = page(node("Welcome back", false, 50));
        for (int i = 0; i < 10; i++) p.kids.add(node("" + i, true, 100 + i * 60));
        return p;
    }

    @Test
    public void hisSecretNumberIsNeverTaught() {
        PhoneEyes.Node keys = keys();
        assertTrue(RecipeEyes.keypad(keys));
        assertTrue(RecipeEyes.byHand(keys, "4", false, false));
        assertTrue(RecipeEyes.byHand(keys, "", false, false));
        assertTrue(RecipeEyes.byHand(keys, "Delete", false, false));
        assertFalse(RecipeEyes.byHand(keys, "Forgot PIN?", false, false));
        // the last key: its page is gone already
        assertTrue(RecipeEyes.byHand(page(node("Cards", true, 50)), "4", false, true));
        assertTrue(RecipeEyes.byHand(null, "٧", true, false));
        assertFalse(RecipeEyes.byHand(page(node("Cards", true, 50)), "1", false, false));
        assertTrue(RecipeEyes.secret(page(node("Enter your PIN", false, 50))));
        assertTrue(RecipeEyes.secret(page(node("أدخل الرمز السري", false, 50))));
        assertFalse(RecipeEyes.secret(page(node("Change PIN", true, 50))));
    }

    @Test
    public void whatItSeesHasNoNumbers() {
        assertEquals("«\u2068Cards\u2069» «\u2068Main •••• ••.•\u2069»", RecipeEyes.buttons(page(node("Cards", true, 50), node("Main 1234 12.4", true, 90), node("Cards", true, 150))));
    }
}
