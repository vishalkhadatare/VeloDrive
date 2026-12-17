import { Router } from "express";
import { asyncHandler } from "../middleware/errorHandler.js";
import {
  cancelScan,
  deleteScanById,
  getLatestScan,
  getScanById,
  getScanHistory,
  getScanStatus,
  pauseScan,
  resumeScan,
  startCustomScan,
  startDeepScan,
  startQuickScan,
  streamScanEvents,
} from "../controllers/scanController.js";
import {
  checkPermissionsHandler,
  emptyRecycleBinHandler,
  getBootstrapHandler,
  getDefaultLocationsHandler,
  getDrivesHandler,
  getFolderContentsHandler,
  getHealth,
  getRecycleBinHandler,
  getTempCandidatesHandler,
  openFileHandler,
  previewFileHandler,
  revealInExplorerHandler,
} from "../controllers/systemController.js";
import {
  deleteFilesHandler,
  getCleanupHistoryHandler,
  getSettingsHandler,
  updateSettingsHandler,
} from "../controllers/cleanupController.js";
import {
  getMeHandler,
  signInHandler,
  signUpHandler,
  updateProfileHandler,
} from "../controllers/authController.js";

const router = Router();

// Health & System
router.get("/health", getHealth);
router.get("/bootstrap", asyncHandler(getBootstrapHandler));
router.get("/drives", asyncHandler(getDrivesHandler));
router.get("/default-locations", asyncHandler(getDefaultLocationsHandler));
router.post("/permissions/check", asyncHandler(checkPermissionsHandler));
router.get("/folders", asyncHandler(getFolderContentsHandler));
router.get("/temp-candidates", asyncHandler(getTempCandidatesHandler));
router.get("/recycle-bin", asyncHandler(getRecycleBinHandler));
router.post("/recycle-bin/empty", asyncHandler(emptyRecycleBinHandler));

// Filesystem Preview / Actions
router.post("/files/preview", asyncHandler(previewFileHandler));
router.post("/files/reveal", asyncHandler(revealInExplorerHandler));
router.post("/files/open", asyncHandler(openFileHandler));
router.post("/files/delete", asyncHandler(deleteFilesHandler));

// Scans & Live SSE Telemetry
router.get("/scans/events", streamScanEvents);
router.get("/scans/latest", asyncHandler(getLatestScan));
router.get("/scans", asyncHandler(getScanHistory));
router.post("/scans/quick", asyncHandler(startQuickScan));
router.post("/scans/deep", asyncHandler(startDeepScan));
router.post("/scans/custom", asyncHandler(startCustomScan));
router.post("/scans/:scanId/pause", asyncHandler(pauseScan));
router.post("/scans/:scanId/resume", asyncHandler(resumeScan));
router.post("/scans/:scanId/cancel", asyncHandler(cancelScan));
router.get("/scans/:scanId/status", asyncHandler(getScanStatus));
router.get("/scans/:scanId", asyncHandler(getScanById));
router.delete("/scans/:scanId", asyncHandler(deleteScanById));

// Authentication & Profile
router.post("/auth/signup", asyncHandler(signUpHandler));
router.post("/auth/signin", asyncHandler(signInHandler));
router.get("/auth/me", asyncHandler(getMeHandler));
router.put("/auth/profile", asyncHandler(updateProfileHandler));

// History & Settings
router.get("/cleanup-history", asyncHandler(getCleanupHistoryHandler));
router.get("/settings", asyncHandler(getSettingsHandler));
router.put("/settings", asyncHandler(updateSettingsHandler));

export default router;
