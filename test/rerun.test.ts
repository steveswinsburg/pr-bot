import { describe, expect, it, vi } from "vitest";
import type { Octokit } from "@octokit/rest";
import { rerunPullRequestWorkflows } from "../src/handlers/rerun.js";

const SHA = "77ad5daed62659e753cba63dd11a296a592988cc";

function mockRun(overrides: {
  id: number;
  workflow_id: number;
  run_number: number;
  conclusion: string | null;
  created_at: string;
}): {
  id: number;
  workflow_id: number;
  run_number: number;
  html_url: string;
  created_at: string;
  status: string;
  conclusion: string | null;
} {
  return {
    html_url: `https://github.com/o/r/actions/runs/${overrides.id}`,
    status: "completed",
    ...overrides,
  };
}

function makeOctokit(runs: ReturnType<typeof mockRun>[]) {
  const reRunWorkflow = vi.fn().mockResolvedValue({});
  const reRunWorkflowFailedJobs = vi.fn().mockResolvedValue({});
  const octokit = {
    actions: {
      listWorkflowRunsForRepo: vi.fn().mockResolvedValue({
        data: { workflow_runs: runs },
      }),
      reRunWorkflow,
      reRunWorkflowFailedJobs,
    },
  } as unknown as Octokit;
  return { octokit, reRunWorkflow, reRunWorkflowFailedJobs };
}

describe("rerunPullRequestWorkflows", () => {
  it("re-runs the latest run per workflow, not only the newest overall", async () => {
    const { octokit, reRunWorkflow } = makeOctokit([
      mockRun({
        id: 1,
        workflow_id: 10,
        run_number: 71,
        conclusion: "success",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 2,
        workflow_id: 20,
        run_number: 92,
        conclusion: "failure",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 3,
        workflow_id: 30,
        run_number: 72,
        conclusion: "success",
        created_at: "2026-11-29T17:10:34Z",
      }),
    ]);

    const msg = await rerunPullRequestWorkflows(
      octokit,
      "usechippy",
      "chippy-reference-service",
      SHA,
      false,
    );

    expect(reRunWorkflow).toHaveBeenCalledTimes(3);
    expect(reRunWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ run_id: 2 }),
    );
    expect(msg).toContain("3");
    expect(msg).toContain("#92");
    expect(msg).toContain("#72");
  });

  it("re-runs failed jobs only on workflows whose latest run failed", async () => {
    const { octokit, reRunWorkflowFailedJobs } = makeOctokit([
      mockRun({
        id: 1,
        workflow_id: 10,
        run_number: 71,
        conclusion: "success",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 2,
        workflow_id: 20,
        run_number: 92,
        conclusion: "failure",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 4,
        workflow_id: 25,
        run_number: 37,
        conclusion: "failure",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 3,
        workflow_id: 30,
        run_number: 72,
        conclusion: "success",
        created_at: "2026-11-29T17:10:34Z",
      }),
    ]);

    const msg = await rerunPullRequestWorkflows(
      octokit,
      "usechippy",
      "chippy-reference-service",
      SHA,
      true,
    );

    expect(reRunWorkflowFailedJobs).toHaveBeenCalledTimes(2);
    expect(reRunWorkflowFailedJobs).toHaveBeenCalledWith(
      expect.objectContaining({ run_id: 2 }),
    );
    expect(reRunWorkflowFailedJobs).toHaveBeenCalledWith(
      expect.objectContaining({ run_id: 4 }),
    );
    expect(msg).toContain("#92");
    expect(msg).toContain("#37");
  });

  it("reports when no workflows failed on rerun failed", async () => {
    const { octokit, reRunWorkflowFailedJobs } = makeOctokit([
      mockRun({
        id: 1,
        workflow_id: 10,
        run_number: 71,
        conclusion: "success",
        created_at: "2026-11-29T17:05:08Z",
      }),
      mockRun({
        id: 3,
        workflow_id: 30,
        run_number: 72,
        conclusion: "success",
        created_at: "2026-11-29T17:10:34Z",
      }),
    ]);

    const msg = await rerunPullRequestWorkflows(
      octokit,
      "usechippy",
      "chippy-reference-service",
      SHA,
      true,
    );

    expect(reRunWorkflowFailedJobs).not.toHaveBeenCalled();
    expect(msg).toContain("2");
    expect(msg).toContain("none failed");
  });
});