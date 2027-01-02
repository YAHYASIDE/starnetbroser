package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

// Fake values only.
public class SignInStepTest {

    private long now = 1_000_000;
    private final SignInStep step = new SignInStep(now);

    private static SignInStep.Seen page(String probe) {
        SignInStep.Seen s = new SignInStep.Seen();
        s.probe = probe;
        s.form = new StarlinkLoginWatch.State("", false, false);
        return s;
    }

    private static SignInStep.Seen form(boolean email, boolean password, String note) {
        SignInStep.Seen s = page(SessionProbe.PROBE_LOGIN);
        s.form = new StarlinkLoginWatch.State("", password, false, "", email, note);
        return s;
    }

    private static SignInStep.Seen code() {
        SignInStep.Seen s = page(SessionProbe.PROBE_LOGIN);
        s.twoStep = true;
        return s;
    }

    private static SignInStep.Seen account(boolean ticket) {
        SignInStep.Seen s = page(SessionProbe.PROBE_ACCOUNT);
        s.ticket = ticket;
        return s;
    }

    private String poll(SignInStep.Seen s) {
        now += SignInStep.POLL_MS;
        return step.poll(s, now);
    }

    private String until(SignInStep.Seen s, int most) {
        for (int i = 0; i < most; i++) {
            String end = poll(s);
            if (end != null) return end;
        }
        return null;
    }

    @Test
    public void signsInWithTheCode() {
        assertNull(until(account(false), 3)); // the account's shell, before the sign-in page
        assertNull(until(form(true, false, "next:ok"), 4));
        assertNull(until(form(false, true, "in:ok"), 4));
        assertEquals(SignInStep.FETCH, poll(code()));
        assertNull(until(code(), 30)); // the mail is read meanwhile
        step.codeTyped(now);
        assertNull(until(code(), 5));
        assertEquals(SignInStep.OK, until(account(true), SignInStep.ACCOUNT_POLLS));
    }

    @Test
    public void aDeviceStillSignedInIsLeft() {
        assertEquals(SignInStep.ALREADY, until(account(true), SignInStep.ACCOUNT_POLLS_UNSEEN));
    }

    @Test
    public void anEmptyAccountShellIsNotASignIn() {
        assertEquals(SignInStep.UNKNOWN, until(account(false), 40));
    }

    @Test
    public void stopsOnTheWrongPasswordAtOnce() {
        SignInStep.Seen s = form(false, true, "in:ok");
        s.form = new StarlinkLoginWatch.State("", true, true, "", false, "wrong");
        assertEquals(SignInStep.WRONG_PASSWORD, poll(s));
    }

    @Test
    public void aCodeRefusedTwiceEndsTheDevice() {
        assertEquals(SignInStep.FETCH, poll(code()));
        step.codeTyped(now);
        assertEquals(SignInStep.FETCH, until(code(), 40));
        step.codeTyped(now);
        assertEquals(SignInStep.CODE_REFUSED, until(code(), 40));
    }

    @Test
    public void noCodeSaysWhy() {
        assertEquals(SignInStep.NO_CODE, new SignInStep(0).codeMissing(false));
        assertEquals(SignInStep.MAIL, new SignInStep(0).codeMissing(true));
        step.codeTyped(now);
        assertEquals(SignInStep.CODE_REFUSED, step.codeMissing(false));
    }

    @Test
    public void aScreenItDoesNotKnowIsLeftWithItsHeading() {
        SignInStep.Seen s = page(SessionProbe.PROBE_OTHER);
        s.heading = "Updated terms";
        assertEquals(SignInStep.UNKNOWN, until(s, SignInStep.UNKNOWN_POLLS));
        assertEquals("Updated terms", step.heading());
    }

    @Test
    public void afterTheSignInAnOfferPageIsLeftForTheAccountOnce() {
        assertNull(poll(form(false, true, "in:ok")));
        SignInStep.Seen offer = page(SessionProbe.PROBE_OTHER);
        offer.ticket = true;
        assertEquals(SignInStep.HOME, until(offer, SignInStep.UNKNOWN_POLLS));
        assertEquals(SignInStep.UNKNOWN, until(offer, SignInStep.UNKNOWN_POLLS));
    }

    @Test
    public void aHumanCheckThatStaysStopsIt() {
        SignInStep.Seen s = form(false, true, "in:ok");
        s.human = true;
        assertEquals(SignInStep.HUMAN, until(s, SignInStep.HUMAN_POLLS));
    }

    @Test
    public void aHumanCheckThatAnswersItselfDoesNot() {
        SignInStep.Seen s = form(true, false, "next:ok");
        s.human = true;
        assertNull(until(s, SignInStep.HUMAN_POLLS - 2));
        assertNull(until(form(false, true, "in:ok"), 10));
    }

    @Test
    public void nothingTypedOrStuckEndsIt() {
        assertEquals(SignInStep.STUCK, until(form(true, false, "wait:e-"), SignInStep.IDLE_POLLS + 1));
        assertEquals(SignInStep.STUCK, new SignInStep(0).poll(form(true, false, "stuck:next"), 10));
    }

    @Test
    public void aPageThatNeverLoadsIsTheInternet() {
        SignInStep.Seen s = page(SessionProbe.PROBE_OTHER);
        s.loaded = false;
        assertEquals(SignInStep.OFFLINE, until(s, 60));
    }

    @Test
    public void knowsTheTicketByName() {
        assertTrue(SignInStep.hasTicket("a=1; Starlink.Com.Access.V1C1=abc"));
        assertTrue(SignInStep.hasTicket("starlink.com.sso=abc"));
        assertFalse(SignInStep.hasTicket("Starlink.Com.Access.V1=; a=1"));
        assertFalse(SignInStep.hasTicket(null));
    }

    @Test
    public void readsThePage() {
        SignInStep.Seen s = new SignInStep.Seen();
        SignInStep.readPage("\"{\\\"h\\\":1,\\\"t\\\":\\\"Hello\\\"}\"", s);
        assertTrue(s.human);
        assertEquals("Hello", s.heading);
        SignInStep.readPage("null", s);
        SignInStep.readPage(null, s);
    }
}
