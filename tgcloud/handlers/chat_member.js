// Kimdir kanalga kirdi yoki chiqdi. Ball shu zahoti yangilanadi.
import { isMemberStatus } from '../lib/util.js';
import { getActiveContest, getChat, getParticipant, setVerified } from '../lib/store.js';
import { trackMember } from '../lib/stats.js';
import { refreshParticipant } from '../lib/telegram.js';

export default async function (update) {
  const member = update.new_chat_member;
  if (member.user.is_bot) return;
  await trackMember(update.chat.id, member.user.id, isMemberStatus(member));

  const contest = await getActiveContest();
  if (!contest) return;
  const participant = await getParticipant(contest.id, member.user.id);
  if (!participant) return;
  const chat = await getChat(update.chat.id);
  if (!chat?.required || chat.required_at > participant.joined_at) return;

  if (isMemberStatus(member)) {
    if (!participant.verified) await refreshParticipant(contest, participant);
  } else {
    await setVerified(contest.id, participant, false);
  }
}
