"use client";
import { t } from "@/lib/i18n";
import { Sheet } from "@/components/ui";
import { ProfileForm } from "@/components/profile-form";

/** Edit profile, opened as a sheet from Settings. */
export function EditProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={t("Your profile")} detent="auto">
      {open && <div className="pt-1"><ProfileForm onSaved={onClose} /></div>}
    </Sheet>
  );
}
