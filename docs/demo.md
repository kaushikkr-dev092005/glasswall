# Hackathon walkthrough

## Open the console

Run `npm run dev`, load `apps/extension/dist` in Chrome, and select **Demo fixtures** in the side panel. Open the loopback dashboard from the panel. Under **Telemetry & connection**, enable **Share privacy-safe event metadata**. Choose **Demo events** in the dashboard.

### A. GitHub security audit

1. Choose **GitHub security audit** and open **View fictional source**. The diff contains a fictional credential and a privileged operation that appears before an authorization check.
2. Choose **Prepare private analysis**. Point out the credential category in **Privacy vault** and the opaque placeholders and ordered relations in the graph. Search the preview for `gw_demo_QuillBasin8844Only` or `releaseCopperPayout`.
3. Click **Approve and run demo**. The result reports an authorization ordering concern and links the two evidence anchors. Open an evidence label to inspect the original line locally.
4. Open **Analysis history** and expand the run. Show phase timings and the fixed finding category. The dashboard receives no original identifier or graph.

### B. Confidential financial analysis

Choose **Confidential financial analysis**. The graph shows revenue and expense relationships and a shared organization placeholder. Exact figures remain in the extension. The local calculation displays **$87,300.00** net and **30.7%** margin, under the matching-period assumption. Approve the demo to see the structural finding.

### C. Sensitive document review

Choose **Sensitive document review**. The approved graph exposes a disclosure and deadline relationship and typed references. Local results link the recipients and deadline to the original evidence. Describe each result as a review prompt for the document owner.

### Show a blocked request

In the dashboard **Fixture lab**, choose **Test blocking**. The harness injects a disallowed field into the scripted Nano response. The guard emits a blocked event before approval or dispatch. Switch to **Privacy firewall** with **Demo events** selected to view the updated count.

## Live extension demonstration

Set up Firebase and Chrome model provisioning using the [README](../README.md). Pin GlassWall and open it from the toolbar while on a regular webpage, or use a GitHub **Files changed** view with a small diff. Sign in to the hosted dashboard and enable sharing if you want to display the live trace.

Prepare the excerpt, inspect the graph, and click **Approve and send graph**. Follow local and cloud timing in the panel. After verification, click **Annotate analyzed tab** and then **Highlight source**. In the dashboard, choose **Live events** and inspect the run. To demonstrate on-device-only execution, prepare a summary or financial task and choose **Finish on device**.
