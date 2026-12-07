import type { Metadata } from "next";
import { PolicyPage } from "../policy-page";

export const metadata: Metadata = {
  title: "Delete Your Account",
  description: "How to delete your Wishlane account and the data that goes with it.",
};

// Public on purpose: Google Play's data-deletion URL must work without signing in.
export default function DeleteAccountPage() {
  return (
    <PolicyPage
      title="Delete Your Account"
      lastUpdated="December 7, 2026"
      intro="You can delete your Wishlane account at any time. Deleting it removes your profile and everything you created, and it cannot be undone."
      sections={[
        {
          title: "Delete it in the app",
          items: [
            "Mobile app: open Profile, then Settings, then Account, and tap Delete Account.",
            "Web: sign in at wishlane.net, open Settings, and choose Delete Account in the Account section.",
          ],
        },
        {
          title: "Ask us to delete it",
          paragraphs: [
            "If you can no longer sign in, email support@berrynora.com from the address on your account and ask us to delete it. We confirm the request and delete the account within 30 days.",
          ],
        },
        {
          title: "What is deleted",
          items: [
            "Your profile, nickname, and profile image.",
            "Your wishlists and items, friend connections, friend groups, and notifications.",
            "Secret Santa events you organize. You also leave any events other people organize.",
            "Your sign-in connection with Apple or Google.",
          ],
        },
        {
          title: "What we keep",
          paragraphs: [
            "We may keep limited records where the law requires it, such as purchase records needed for tax and accounting. An active App Store or Google Play subscription is not canceled by deleting your account, so cancel it in your store account settings first.",
          ],
        },
      ]}
    />
  );
}
