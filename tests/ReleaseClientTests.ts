import { test } from "node:test";
import assert from "assert/strict";
import { ReleaseError } from "../GitHubClients/Errors/ReleaseError.ts";
import { ReleaseClient } from "../GitHubClients/ReleaseClient.ts";

test("getReleases |> with_not_found_response |> throws_error", async (t) => {
	// Arrange
	const ownerName = "KinsonDigital";
	const repoName = "kd_clients";
	const token = "test-token";
	const client = new ReleaseClient(ownerName, repoName, token);
	const stubbedResponse = new Response("", {
		status: 404,
		statusText: "Not Found",
	});

	let expectedMsg = `The releases for the repository owner '${ownerName}'`;
	expectedMsg += ` and for the repository '${repoName}' could not be found.`;

	t.mock.method(client, "requestGET", (_: string) => Promise.resolve(stubbedResponse));

	// Act
	const act = async () => await client.getReleases(1, 10);

	// Assert
	await assert.rejects(act, (error: unknown) => {
		assert.ok(error instanceof ReleaseError);
		assert.ok(error.message.includes(expectedMsg));
		return true;
	});
});

test("updateReleaseById |> with_not_found_response |> throws_error", async (t) => {
	// Arrange
	const ownerName = "KinsonDigital";
	const repoName = "kd_clients";
	const token = "test-token";
	const client = new ReleaseClient(ownerName, repoName, token);
	const releaseId = 123;
	const text = "test value";
	const stubbedResponse = new Response("", {
		status: 404,
		statusText: "Not Found",
	});

	const expectedMsg = `A release with the release if of '${releaseId}' does not exist.`;

	t.mock.method(client, "requestPATCH", (_: string) => Promise.resolve(stubbedResponse));

	// Act
	const act = async () => await client.updateReleaseById(releaseId, text);

	// Assert
	await assert.rejects(act, (error: unknown) => {
		assert.ok(error instanceof ReleaseError);
		assert.ok(error.message.includes(expectedMsg));
		return true;
	});
});

test("updateReleaseById |> when_not_ok_or_not_found_response |> throws_error", async (t) => {
	// Arrange
	const ownerName = "KinsonDigital";
	const repoName = "kd_clients";
	const token = "test-token";
	const client = new ReleaseClient(ownerName, repoName, token);
	const releaseId = 123;
	const text = "test value";
	const stubbedResponse = new Response("", {
		status: 400,
		statusText: "whoops",
	});

	const expectedMsg = `Status Code: 400 - whoops`;

	t.mock.method(client, "requestPATCH", (_: string) => Promise.resolve(stubbedResponse));

	// Act
	const act = async () => await client.updateReleaseById(releaseId, text);

	// Assert
	await assert.rejects(act, (error: unknown) => {
		assert.ok(error instanceof Error);
		assert.ok(error.message.includes(expectedMsg));
		return true;
	});
});

test("updateReleaseById |> when_updating_release |> updates_the_release", async (t) => {
	// Arrange
	const ownerName = "KinsonDigital";
	const repoName = "kd_clients";
	const token = "test-token";
	const client = new ReleaseClient(ownerName, repoName, token);
	const releaseId = 123;
	const text = "test value";
	const stubbedResponse = new Response("", {
		status: 200,
	});

	const spyRequestPATCH = t.mock.method(client, "requestPATCH", (_: string) => Promise.resolve(stubbedResponse));

	// Act
	await client.updateReleaseById(releaseId, text);

	// Assert
	assert.deepStrictEqual(spyRequestPATCH.mock.calls.length, 1);
	assert.deepStrictEqual(
		spyRequestPATCH.mock.calls[0]?.arguments[0],
		"https://api.github.com/repos/KinsonDigital/kd_clients/releases/123",
	);
	assert.deepStrictEqual(spyRequestPATCH.mock.calls[0]?.arguments[1], JSON.stringify({ body: text }));
});
