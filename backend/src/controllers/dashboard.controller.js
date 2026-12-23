import { z } from "zod";
import {
  getDashboardSummary,
  getMonthlyStatistics,
  getPaymentDistribution,
  getRecentTransactions,
  getUpcomingEvents,
  getRecentAnnouncements,
  getMyTasks
} from "../services/dashboard.service.js";

function validateQuery(schema, query) {
  const result = schema.safeParse(query);
  if (!result.success) {
    const error = new Error("Invalid query parameters");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}

export async function summaryController(req, res, next) {
  try {
    const summary = await getDashboardSummary();
    const role = req.user.role;
    const financial = {
      totalVerifiedDonationsPaise: summary.totalVerifiedDonationsPaise,
      totalApprovedExpensesPaise: summary.totalApprovedExpensesPaise,
      availableBalancePaise: summary.availableBalancePaise
    };

    if (role === "TREASURER") {
      return res.json({ success: true, data: { role, financial, pendingVerificationItems: summary.pendingVerificationItems } });
    }
    if (role === "SECRETARY") {
      return res.json({
        success: true,
        data: {
          role,
          registeredMembers: summary.registeredMembers,
          upcomingEvents: summary.upcomingEvents
        }
      });
    }
    if (role === "MEMBER" || role === "VOLUNTEER") {
      return res.json({
        success: true,
        data: {
          role,
          upcomingEvents: summary.upcomingEvents
        }
      });
    }
    res.json({ success: true, data: { role, ...summary, financial } });
  } catch (error) {
    next(error);
  }
}

export async function financialOverviewController(req, res, next) {
  try {
    const summary = await getDashboardSummary();
    const distribution = await getPaymentDistribution();
    res.json({
      success: true,
      data: {
        totalVerifiedDonationsPaise: summary.totalVerifiedDonationsPaise,
        totalApprovedExpensesPaise: summary.totalApprovedExpensesPaise,
        availableBalancePaise: summary.availableBalancePaise,
        paymentMethodDistribution: distribution
      }
    });
  } catch (error) {
    next(error);
  }
}

export async function monthlyStatisticsController(req, res, next) {
  try {
    const { months } = validateQuery(z.object({
      months: z.coerce.number().int().min(1).max(24).default(12)
    }), req.query);
    const data = await getMonthlyStatistics(months);
    res.json({ success: true, data: { months: data } });
  } catch (error) {
    next(error);
  }
}

export async function recentTransactionsController(req, res, next) {
  try {
    const { page, limit } = validateQuery(z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(10)
    }), req.query);
    const data = await getRecentTransactions(page, limit);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function upcomingEventsController(req, res, next) {
  try {
    const { limit } = validateQuery(z.object({
      limit: z.coerce.number().int().min(1).max(50).default(10)
    }), req.query);
    res.json({ success: true, data: { events: await getUpcomingEvents(limit) } });
  } catch (error) {
    next(error);
  }
}

export async function recentAnnouncementsController(req, res, next) {
  try {
    const { limit } = validateQuery(z.object({
      limit: z.coerce.number().int().min(1).max(50).default(10)
    }), req.query);
    res.json({ success: true, data: { announcements: await getRecentAnnouncements(limit) } });
  } catch (error) {
    next(error);
  }
}

export async function myTasksController(req, res, next) {
  try {
    const { limit } = validateQuery(z.object({
      limit: z.coerce.number().int().min(1).max(50).default(20)
    }), req.query);
    res.json({ success: true, data: { tasks: await getMyTasks(req.user._id.toString(), limit) } });
  } catch (error) {
    next(error);
  }
}
