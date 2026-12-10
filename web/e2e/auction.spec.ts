import { expect, test } from "@playwright/test";

test.describe("Auction", () => {
  test("host a room, a friend joins with the code, bid on the first player", async ({ page, browser }) => {
    await page.goto("/auction");
    await page.getByPlaceholder("Host").fill("E2E Host");
    await page.getByRole("radio", { name: "IPL 2026 replay" }).click();
    await page.getByRole("button", { name: "More friends" }).click();
    await page.getByRole("radio", { name: "Fast" }).click();
    await page.getByRole("button", { name: "Create room" }).click();
    await page.waitForURL(/\/auction\/[A-Z0-9]{6}$/);
    const code = page.url().split("/").pop()!;

    // A friend opens the link in their own browser and takes a seat.
    const friendContext = await browser.newContext();
    const friend = await friendContext.newPage();
    await friend.goto(`/auction/${code}`);
    await friend.getByPlaceholder("Your name").fill("E2E Friend");
    await friend.getByRole("button", { name: "Join", exact: true }).click();
    await expect(friend.getByText("Waiting for the host to start.")).toBeVisible();
    await expect(page.getByText("E2E Friend")).toBeVisible();      // the host sees them arrive live

    await page.getByRole("button", { name: "Start the auction" }).click();
    const bid = page.getByRole("button", { name: /^Bid ₹/ });
    await expect(bid).toBeEnabled({ timeout: 30_000 });
    await bid.click();
    // Our bid lands in the room, and the friend sees the same lot.
    await expect(page.getByText("Nobody has bid yet.")).toHaveCount(0);
    await expect(friend.getByRole("button", { name: /^Bid ₹/ })).toBeVisible();
    await friendContext.close();
  });
});
