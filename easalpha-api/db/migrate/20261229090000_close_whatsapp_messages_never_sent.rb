# Until 29 Dec 2026 the delivery job could not read its message under Row-Level Security, so on production every
# message a linked phone should have sent stayed "queued" and never left. Those are old login codes, invitations and
# receipts. Sending them now would only confuse, so they are closed as failed with the reason and the Send Logs stop
# showing them as waiting. Every queued message is closed, the newest too: this runs before the new API starts, the
# old worker already took each one's job and did nothing with it, so no job is left that would send it.
class CloseWhatsappMessagesNeverSent < ActiveRecord::Migration[8.1]
  def up
    execute(<<~SQL)
      UPDATE whatsapp_messages
      SET status = 'failed', error = 'Never sent: the sender could not read its queue (fixed 29 Dec 2026)', updated_at = now()
      WHERE status = 'queued'
    SQL
  end

  def down; end
end
