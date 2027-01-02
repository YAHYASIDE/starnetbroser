package com.starnetbroser.localbrowser;

import org.junit.runner.Description;
import org.junit.runner.JUnitCore;
import org.junit.runner.Request;
import org.junit.runner.Result;
import org.junit.runner.manipulation.Filter;

/** args: the test class, then a regex of test names («-» before it = all the others). Prints how many ran, so a part that runs nothing is seen. */
public class Some {
    public static void main(String[] args) throws Exception {
        final boolean not = args.length > 1 && args[1].startsWith("-");
        final String names = args.length < 2 ? ".*" : not ? args[1].substring(1) : args[1];
        Request request = Request.aClass(Class.forName("com.starnetbroser.localbrowser." + args[0])).filterWith(new Filter() {
            @Override
            public boolean shouldRun(Description d) {
                return d.getMethodName() == null || d.getMethodName().matches(names) != not;
            }

            @Override
            public String describe() {
                return names;
            }
        });
        JUnitCore core = new JUnitCore();
        core.addListener(new org.junit.internal.TextListener(System.out));
        Result result = core.run(request);
        System.out.println("RAN " + result.getRunCount() + " FAILED " + result.getFailureCount() + " SKIPPED " + result.getIgnoreCount());
        System.exit(result.wasSuccessful() && result.getRunCount() > 0 ? 0 : 1);
    }
}
