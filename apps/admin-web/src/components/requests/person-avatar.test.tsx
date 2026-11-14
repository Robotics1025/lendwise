import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AVATAR_LABEL, PersonAvatar, avatarUrl } from "./parts";

describe("PersonAvatar", () => {
  it("shows initials only without an account", () => {
    render(<PersonAvatar name="Sarah Namutebi" />);
    expect(screen.getByText("SN")).toBeInTheDocument();
    expect(screen.queryByTestId("person-avatar-photo")).toBeNull();
  });

  it("shows nothing but initials when the borrower has no photo", () => {
    render(<PersonAvatar name="Sarah Namutebi" accountId="acc-sarah" avatarVersion={null} />);
    expect(screen.queryByTestId("person-avatar-photo")).toBeNull();
  });

  it("shows the borrower's photo, versioned, labelled as not verified", () => {
    render(<PersonAvatar name="Sarah Namutebi" accountId="acc-sarah" avatarVersion={3} />);
    const photo = screen.getByTestId("person-avatar-photo");
    expect(photo).toHaveAttribute("src", "/api/customers/acc-sarah/avatar?v=3");
    expect(photo).toHaveAttribute("title", AVATAR_LABEL);
    expect(photo).toHaveAttribute("alt", "");
    expect(AVATAR_LABEL).toBe("Profile photo (chosen by borrower, not verified)");
  });

  it("tries the photo when the version is unknown and falls back to initials on error", () => {
    render(<PersonAvatar name="James Okello" accountId="acc-james" />);
    const photo = screen.getByTestId("person-avatar-photo");
    expect(photo).toHaveAttribute("src", "/api/customers/acc-james/avatar");
    fireEvent.error(photo);
    expect(screen.queryByTestId("person-avatar-photo")).toBeNull();
    expect(screen.getByText("JO")).toBeInTheDocument();
  });

  it("encodes the account id in the URL", () => {
    expect(avatarUrl("a/b", 1)).toBe("/api/customers/a%2Fb/avatar?v=1");
  });
});
