import { HardDrive, ShieldCheck } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useStorageStore } from "@/store/useStorageStore";

export function AboutModal() {
  const { aboutOpen, setAboutOpen } = useStorageStore();

  return (
    <Modal
      open={aboutOpen}
      onOpenChange={setAboutOpen}
      title="About VeloDrive"
      description="Intelligent Disk Engine · MERN Stack"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4 text-xs text-text-secondary">
        <div className="flex items-center gap-3 rounded-md border border-border bg-bg-secondary p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-btn-primary text-btn-primary-text">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-text-primary">
              VeloDrive v1.0.0
            </p>
            <p className="text-xs text-text-muted">
              Full-Stack Storage Analyzer &amp; Safe Duplicate Cleaner
            </p>
          </div>
        </div>

        <div className="space-y-2 leading-relaxed">
          <p>
            VeloDrive combines a React 18 frontend with a Node.js + Express.js
            concurrent filesystem engine, 3-stage SHA-256 content hashing,
            Windows Recycle Bin integration, and local MongoDB persistence.
          </p>
          <div className="flex items-start gap-2 rounded-md border border-border bg-bg-secondary p-3">
            <ShieldCheck className="h-4 w-4 shrink-0 text-text-primary mt-0.5" />
            <p>
              <strong className="text-text-primary">Local-First Privacy:</strong>{" "}
              All scanning, hashing, and history stay strictly on your machine.
              Zero telemetry or external uploads.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-border-divider">
          <Button variant="primary" onClick={() => setAboutOpen(false)}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
