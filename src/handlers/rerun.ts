import type { Octokit } from "@octokit/rest";

type WorkflowRun = {
  id: number;
  workflow_id: number;
  run_number: number;
  html_url: string;
  created_at: string;
  status: string;
  conclusion: string | null;
};

function latestRunPerWorkflow(runs: WorkflowRun[]): WorkflowRun[] {
  const byWorkflow = new Map<number, WorkflowRun>();
  for (const run of runs) {
    const prev = byWorkflow.get(run.workflow_id);
    if (!prev || new Date(run.created_at) >= new Date(prev.created_at)) {
      byWorkflow.set(run.workflow_id, run);
    }
  }
  return [...byWorkflow.values()].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
}

function isFailedConclusion(conclusion: string | null): boolean {
  return conclusion === "failure" || conclusion === "cancelled";
}

function runLink(run: WorkflowRun): string {
  return `[#${run.run_number}](${run.html_url})`;
}

export async function rerunPullRequestWorkflows(
  octokit: Octokit,
  owner: string,
  repo: string,
  headSha: string,
  failedOnly: boolean,
): Promise<string> {
  const { data } = await octokit.actions.listWorkflowRunsForRepo({
    owner,
    repo,
    head_sha: headSha,
    per_page: 100,
  });

  const runs = data.workflow_runs as WorkflowRun[];
  if (!runs.length) {
    return `No GitHub Actions workflow runs found for commit \`${headSha.slice(0, 7)}\`.`;
  }

  const latestPerWorkflow = latestRunPerWorkflow(runs);

  if (failedOnly) {
    const failed = latestPerWorkflow.filter((run) =>
      isFailedConclusion(run.conclusion),
    );
    if (!failed.length) {
      const latest = latestPerWorkflow[latestPerWorkflow.length - 1]!;
      const n = latestPerWorkflow.length;
      const wfNote =
        n > 1
          ? ` Checked **${n}** workflows for this commit; none failed.`
          : "";
      return `Latest run ${runLink(latest)} did not fail (status: ${latest.status}, conclusion: ${latest.conclusion ?? "none"}).${wfNote} Use \`@prbot rerun\` to re-run either way.`;
    }
    for (const run of failed) {
      await octokit.actions.reRunWorkflowFailedJobs({
        owner,
        repo,
        run_id: run.id,
      });
    }
    const links = failed.map(runLink).join(", ");
    return `Re-running **failed jobs** on workflow run${failed.length > 1 ? "s" : ""} ${links}.`;
  }

  for (const run of latestPerWorkflow) {
    await octokit.actions.reRunWorkflow({
      owner,
      repo,
      run_id: run.id,
    });
  }

  const links = latestPerWorkflow.map(runLink).join(", ");
  const wfNote =
    latestPerWorkflow.length > 1
      ? ` (**${latestPerWorkflow.length}** workflows)`
      : "";
  return `Re-running workflow${latestPerWorkflow.length > 1 ? "s" : ""} ${links}${wfNote} for commit \`${headSha.slice(0, 7)}\`.`;
}