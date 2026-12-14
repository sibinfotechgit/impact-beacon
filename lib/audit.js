export async function audit(client, userId, action, entityType, entityId = null, details = {}) {
  await client.query(
    "INSERT INTO activity_logs (actor_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)",
    [userId, action, entityType, entityId, JSON.stringify(details)]
  );
}

export async function notify(client, { recipientId = null, recipientEmail, type, subject, body, relatedType = null, relatedId = null }) {
  await client.query(
    `INSERT INTO notifications (recipient_id, recipient_email, type, subject, body, related_type, related_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [recipientId, recipientEmail, type, subject, body, relatedType, relatedId]
  );
}
