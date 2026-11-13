import { expect, test } from "@playwright/test";

import { checkBothThemes, isPhone, signIn } from "./helpers";

test("the help desk opens a conversation beside the inbox, with the borrower's details", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "ops");
  await page.goto("/chats/t-1");
  const log = page.getByRole("log", { name: "Messages in LW-7K2Q9P" });
  await expect(log.getByText("Any news?")).toBeVisible();
  await expect(log.getByText("Thanks Sarah. I am checking with the provider now.")).toBeVisible();
  if (isPhone(page)) {
    // Phones show the thread alone, with a way back.
    await expect(page.getByRole("button", { name: "Back to inbox" })).toBeVisible();
    await expect(page.getByRole("region", { name: /Inbox$/ })).toBeHidden();
  } else {
    await expect(page.getByRole("region", { name: /Inbox$/ }).getByRole("link", { name: /Money not received/ })).toBeVisible();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByRole("link", { name: "View profile" })).toHaveAttribute("href", "/customers/acc-sarah");
    await expect(details.getByRole("link", { name: "Call" })).toHaveAttribute("href", "tel:+256772000456");
    await expect(details.getByText("UGX 760,000")).toBeVisible();
  }
  await checkBothThemes(page, "redesign/chats");
});

test("the inbox: tabs, unread badges and picking a conversation without losing the list", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "ops");
  await page.goto("/chats");
  const inbox = page.getByRole("region", { name: /Inbox$/ });
  await expect(inbox.getByRole("link", { name: /Money not received/ })).toContainText("3 unread messages");
  await expect(inbox.getByRole("link", { name: /Clearance letter/ })).toBeVisible();
  await checkBothThemes(page, "redesign/chats-inbox");

  await page.getByRole("tab", { name: "Closed" }).click();
  await expect(inbox.getByRole("link", { name: /How do I raise my limit/ })).toBeVisible();
  await expect(inbox.getByRole("link", { name: /Clearance letter/ })).toHaveCount(0);
  await page.getByRole("tab", { name: /^All/ }).click();

  await inbox.getByRole("link", { name: /Can I pay a little late/ }).click();
  await expect(page).toHaveURL(/\/chats\/t-4$/);
  await expect(page.getByRole("log", { name: "Messages in LW-ES44RT" }).getByText(/My salary is delayed/)).toBeVisible();
  if (isPhone(page)) {
    await page.getByRole("button", { name: "Back to inbox" }).click();
    await expect(page).toHaveURL(/\/chats$/);
    await expect(inbox).toBeVisible();
  } else {
    // The inbox stayed (no reload) and marks the conversation open.
    await expect(inbox.getByRole("link", { name: /Can I pay a little late/ })).toHaveAttribute("aria-current", "true");
    await expect(inbox.getByRole("link", { name: /Can I pay a little late/ })).not.toContainText("unread");
  }
});

test("home shows the money, loans by state, work and activity as cards", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /^Welcome, Grace$/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lent out" })).toContainText("UGX 184,500,000");
  await expect(page.getByRole("region", { name: "Loans by state" }).getByRole("img")).toHaveAttribute("aria-label", "Loans by state: Repaying 25, Paid off 13, Late 6, Money being sent 3, Money not sent 1.");
  await expect(page.getByRole("heading", { name: "Latest" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View all requests" })).toBeVisible();
  await checkBothThemes(page, "redesign/home");
});
