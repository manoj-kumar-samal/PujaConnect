import { Event } from "../models/Event.js";
import { Task } from "../models/Task.js";
import { EventCounter } from "../models/EventCounter.js";
import { TaskCounter } from "../models/TaskCounter.js";
import { AuditLog } from "../models/AuditLog.js";

async function nextCounter(Counter, key, prefix, model, field, year) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const counter = await Counter.findOneAndUpdate(
      { _id: key },
      { $inc: { sequence: 1 } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );
    const number = `${prefix}-${year}-${String(counter.sequence).padStart(4, "0")}`;
    if (!(await model.exists({ [field]: number }))) return number;
  }
  throw new Error(`Unable to allocate unique ${prefix} number`);
}

export function generateEventNumber(date = new Date()) {
  const year = new Date(date).getUTCFullYear();
  return nextCounter(EventCounter, `event:${year}`, "EVT", Event, "eventNumber", year);
}

export function generateTaskNumber(date = new Date()) {
  const year = new Date(date).getUTCFullYear();
  return nextCounter(TaskCounter, `task:${year}`, "TASK", Task, "taskNumber", year);
}

export async function recordEventTaskAudit(actor, action, entityType, entity, details = {}) {
  await AuditLog.create({
    action,
    actorId: actor._id,
    targetId: null,
    details: {
      entityType,
      entityId: entity._id.toString(),
      number: entity.eventNumber || entity.taskNumber,
      ...details
    },
    ipAddress: null
  });
}
