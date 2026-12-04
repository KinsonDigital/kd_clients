import { test } from "node:test";
import assert from "assert/strict";
import { PullRequestClient } from "../GitHubClients/PullRequestClient.ts";

test("requestReviewers |> with-pr-number-less-than-one |> throws-error", async () => {
	// Arrange
	const sut = new PullRequestClient("test-owner", "test-repo", "test-token");

	// Act & Assert
	await assert.rejects(async () => await sut.requestReviewers(0, "test-reviewers"));
});

test("requestReviewers |> with-undefined-reviewers |> throws-error", async () => {
	// Arrange
	const sut = new PullRequestClient("test-owner", "test-repo", "test-token");

	const reviewers: string = undefined!;

	// Act & Assert
	await assert.rejects(async () => await sut.requestReviewers(123, reviewers));
});

test("requestReviewers |> when-using-single-reviewer-name |> adds-reviewer-to-pr", async (t) => {
	// Arrange
	const sut = new PullRequestClient("test-owner", "test-repo", "test-token");

	const spy_requestPOST = t.mock.method(sut, "requestPOST", (_url: string, _body: string) => {
		assert.deepStrictEqual(_url, "https://api.github.com/repos/test-owner/test-repo/pulls/123/requested_reviewers");
		assert.deepStrictEqual(_body, '{"reviewers":["test-reviewer"]}');

		return Promise.resolve(new Response(null, { status: 201 }));
	});

	// Act
	await sut.requestReviewers(123, "test-reviewer");

	// Assert
	assert.strictEqual(spy_requestPOST.mock.callCount(), 1);
});

test("requestReviewers |> when-using-multiple-reviewer-names |> adds-all-reviewers-to-pr", async (t) => {
	// Arrange
	const sut = new PullRequestClient("test-owner", "test-repo", "test-token");

	const spy_requestPOST = t.mock.method(sut, "requestPOST", (_url: string, _body: string) => {
		assert.deepStrictEqual(_url, "https://api.github.com/repos/test-owner/test-repo/pulls/456/requested_reviewers");
		assert.deepStrictEqual(_body, '{"reviewers":["test-reviewer-1","test-reviewer-2"]}');

		return Promise.resolve(new Response(null, { status: 201 }));
	});

	const reviewers: string[] = ["test-reviewer-1", "test-reviewer-2"];

	// Act
	await sut.requestReviewers(456, reviewers);

	// Assert
	assert.strictEqual(spy_requestPOST.mock.callCount(), 1);
});
