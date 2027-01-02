
import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
import { persistedValuesEqual } from "../services/adminMutationMetadata.js";

const NOT_FOUND = "ADMIN_AUDIT_STORY_NOT_FOUND";

function controlError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function createStoryRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
  auditTransaction = withAdminAuditTransaction,
} = {}) {
  const router = express.Router();

// --------------------------------------------------
// PUBLIC: Get approved stories
// GET /api/stories
// --------------------------------------------------
router.get("/", async (_req, res) => {
  try {
    const stories = await db.story.findMany({
      where: {
        status: "APPROVED",
      },
      orderBy: [
        { featured: "desc" },
        { createdAt: "desc" },
      ],
      select: {
        id: true,
        authorName: true,
        destination: true,
        journeyType: true,
        content: true,
        featured: true,
        createdAt: true,
      },
    });

    return res.json({
      success: true,
      stories,
    });
  } catch (error) {
    console.error("Fetch public stories error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load stories.",
    });
  }
});

// --------------------------------------------------
// STUDENT: Submit a story
// POST /api/stories
// Requires login
// --------------------------------------------------
router.post("/", authenticate, async (req, res) => {
  try {
    // In the current Prisma schema, student accounts use USER.
    if (req.user.role !== "USER") {
      return res.status(403).json({
        success: false,
        message: "Only student accounts can submit stories.",
      });
    }

    const { authorName, destination, journeyType, content } = req.body;

    if (
      typeof authorName !== "string" ||
      typeof destination !== "string" ||
      typeof journeyType !== "string" ||
      typeof content !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid story details.",
      });
    }

    const cleanAuthorName = authorName.trim();
    const cleanDestination = destination.trim();
    const cleanJourneyType = journeyType.trim();
    const cleanContent = content.trim();

    if (
      !cleanAuthorName ||
      !cleanDestination ||
      !cleanJourneyType ||
      !cleanContent
    ) {
      return res.status(400).json({
        success: false,
        message: "Please complete all story fields.",
      });
    }

    if (
      cleanAuthorName.length > 80 ||
      cleanDestination.length > 100 ||
      cleanJourneyType.length > 50 ||
      cleanContent.length < 20 ||
      cleanContent.length > 5000
    ) {
      return res.status(400).json({
        success: false,
        message: "Please check the length of your story details.",
      });
    }

    // Save the story using the authenticated user's database ID.
    const story = await db.story.create({
      data: {
        authorName: cleanAuthorName,
        destination: cleanDestination,
        journeyType: cleanJourneyType,
        content: cleanContent,
        userId: req.user.id,
        status: "PENDING",
      },
      select: {
        id: true,
        authorName: true,
        destination: true,
        journeyType: true,
        content: true,
        status: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Your story has been submitted for admin review.",
      story,
    });
  } catch (error) {
    console.error("Submit story error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to submit your story.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Get all stories
// GET /api/stories/admin/all
// --------------------------------------------------
router.get("/admin/all", authenticate, authorizeAdmin, async (_req, res) => {
  try {
    const stories = await db.story.findMany({
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        agency: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const counts = await db.story.groupBy({
      by: ["status"],
      _count: {
        id: true,
      },
    });

    return res.json({
      success: true,
      stories,
      counts: {
        total: stories.length,
        pending:
          counts.find((item) => item.status === "PENDING")?._count.id || 0,
        approved:
          counts.find((item) => item.status === "APPROVED")?._count.id || 0,
        rejected:
          counts.find((item) => item.status === "REJECTED")?._count.id || 0,
        featured: stories.filter((story) => story.featured).length,
      },
    });
  } catch (error) {
    console.error("Admin fetch stories error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load admin stories.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Update story status / featured / admin note
// PATCH /api/stories/admin/:id
// --------------------------------------------------
router.patch("/admin/:id", authenticate, authorizeAdmin, async (req, res) => {
  try {
    const { status, featured, adminNote } = req.body;

    const data = {};

    if (status !== undefined) {
      if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid story status.",
        });
      }

      data.status = status;
      data.reviewedAt = status === "PENDING" ? null : new Date();
    }

    if (featured !== undefined) {
      if (typeof featured !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Featured must be true or false.",
        });
      }

      data.featured = featured;
    }

    if (adminNote !== undefined) {
      if (typeof adminNote !== "string" || adminNote.length > 2000) {
        return res.status(400).json({
          success: false,
          message: "Invalid admin note.",
        });
      }

      data.adminNote = adminNote.trim() || null;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid changes were provided.",
      });
    }

    const story = await auditTransaction(db, req, async (transaction, audit) => {
      const existing = await transaction.story.findUnique({
        where: { id: req.params.id },
        select: { id: true, status: true, featured: true, adminNote: true },
      });
      if (!existing) throw controlError(NOT_FOUND);

      const updated = await transaction.story.update({
        where: { id: req.params.id },
        data,
      });

      const changedFields = [];
      const metadata = { changedFields };
      if (data.status !== undefined && !persistedValuesEqual(existing.status, data.status)) {
        changedFields.push("status");
        metadata.previousStatus = existing.status;
        metadata.newStatus = updated.status;
      }
      if (data.featured !== undefined && !persistedValuesEqual(existing.featured, data.featured)) {
        changedFields.push("featured");
        metadata.previousFeatured = existing.featured;
        metadata.newFeatured = updated.featured;
      }
      const adminNoteChanged = data.adminNote !== undefined && !persistedValuesEqual(existing.adminNote, data.adminNote);
      if (adminNoteChanged) changedFields.push("adminNote");
      metadata.adminNoteChanged = adminNoteChanged;

      await audit.record({
        action: "story.update",
        resourceType: "STORY",
        resourceId: existing.id,
        metadata,
      });
      return updated;
    });

    return res.json({
      success: true,
      message: "Story updated successfully.",
      story,
    });
  } catch (error) {
    console.error("Admin update story error:", error);

    if (error?.code === NOT_FOUND || error?.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Story not found.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update story.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Delete a story
// DELETE /api/stories/admin/:id
// --------------------------------------------------
router.delete("/admin/:id", authenticate, authorizeAdmin, async (req, res) => {
  try {
    await auditTransaction(db, req, async (transaction, audit) => {
      const existing = await transaction.story.findUnique({
        where: { id: req.params.id },
        select: { id: true },
      });
      if (!existing) throw controlError(NOT_FOUND);

      await transaction.story.delete({ where: { id: req.params.id } });
      await audit.record({
        action: "story.delete",
        resourceType: "STORY",
        resourceId: existing.id,
        metadata: {},
      });
    });

    return res.json({
      success: true,
      message: "Story deleted successfully.",
    });
  } catch (error) {
    console.error("Admin delete story error:", error);

    if (error?.code === NOT_FOUND || error?.code === "P2025") {
      return res.status(404).json({
        success: false,
        message: "Story not found.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to delete story.",
    });
  }
});

  return router;
}

export default createStoryRouter();
