"""Audience feedback model. No clinical inference, provider calls, or default votes."""
from __future__ import annotations
import copy
import math

SCHEMA = 3
VERSION = '3.0.0-live-audience'
QUESTIONS = {
    'conversation': {
        'id': 'conversation-v1',
        'text': 'How effectively is this conversation creating the conditions for an open and honest debrief?',
        'low': 'Not effectively', 'high': 'Very effectively',
        'scope': 'Audience perception of the conversation, not a competence assessment.',
    },
    'character': {
        'id': 'character-confidence-v1',
        'text': 'Based on this conversation, how confident are you that this character will respond constructively when a team member raises a concern?',
        'low': 'Not confident', 'high': 'Highly confident',
        'scope': 'Confidence in the fictional character, not a score for the debriefing group.',
    },
}
ROLES = ['Nephrologist', 'EM Attending', 'EM Resident', 'Dialysis RN', 'Paramedic', 'RRT RN']


def character_cases():
    """Reviewable role-play drafts, not transcripts or assessments of the actors."""
    perspectives = [
        ('I want to discuss what happened when a concern was raised and how we responded to one another.',
         'Explore the experience of advocating for a concern that was not fully explored. Do not invent a laboratory result or a treatment indication.'),
        ('I was trying to keep the team moving. What part of the interaction would you like to discuss?',
         'Explore the tension between leading decisively and making space for another perspective. Do not imply that certainty or authority proves correctness.'),
        ('I was following the lead, but I am willing to talk through what I understood.',
         'Explore uncertainty and speaking up within a hierarchy. Do not equate junior status with incompetence.'),
        ('I would like us to understand what each person noticed and whether concerns were heard.',
         'Explore whether a nursing perspective was invited, acknowledged, and considered. Do not invent which lines this role spoke in the video.'),
        ('I can talk about my role and what information the team shared with me.',
         'Explore shared understanding and communication across roles. Do not invent procedure attempts, orders, or outcomes.'),
        ('I would like to compare what we each understood during the response.',
         'Explore communication, escalation, and shared understanding from the rapid-response nurse perspective. RRT means rapid response team here, not respiratory therapist.'),
    ]
    result = []
    for i, (role, (opening, focus)) in enumerate(zip(ROLES, perspectives)):
        result.append(dict(
            id=i, title=role, character=role, badge='VIDEO CHARACTER / DEBRIEFING PRACTICE',
            prompt=f'Debrief the fictional {role} from the shared simulation video. Explore observable interactions, reasoning, and possible next steps. Do not assume facts that have not been established.' + (' RRT RN means rapid response nurse.' if role == 'RRT RN' else ''),
            opening=opening, concern=focus,
            persona=f'Portray only the fictional {role} from the workshop simulation, not the real actor. {focus} Use only faculty-approved case facts. If a fact is absent, say it is not established rather than inventing it. Respond to genuine curiosity and specific observations; never become agreeable merely because time or turns pass. Acknowledge uncertainty. Do not provide clinical treatment instructions.',
            targets=['observation', 'perspective', 'acknowledge', 'invite', 'agreement'], threshold=3,
            levels=[opening, 'What were you noticing at that moment? I want to understand the specific concern.',
                    'That helps clarify the interaction. What specific change could we agree to try next time?'],
            takeaway='Separate observation from interpretation, explore reasoning, and agree on a concrete next step.',
            approved=False, references='',
            author_note='Draft role-play. Faculty must align this character with the final video and approve it before live AI use.'
        ))
    return result


def new_feedback(question_id='conversation'):
    return dict(schema=SCHEMA, question=copy.deepcopy(QUESTIONS[question_id]),
                started_at=None, ended_at=None, timeline=[], markers=[], sequences={},
                graph_revealed=False, transcript_source='built-in', show_average=True)


def elapsed(feedback, now):
    if feedback['started_at'] is None:
        return 0.0
    stop = feedback['ended_at'] if feedback['ended_at'] is not None else now
    previous = feedback['timeline'][-1]['t'] if feedback['timeline'] else 0.0
    return round(max(previous, 0.0, stop - feedback['started_at']), 3)


def summary(votes):
    """One latest value per anonymous browser session; never average update events."""
    values = list(votes.values())
    if not values:
        return dict(average=None, count=0, minimum=None, maximum=None)
    return dict(average=round(math.fsum(values) / len(values), 2), count=len(values),
                minimum=min(values), maximum=max(values))


def sample(feedback, votes, now):
    """Last observation per wall-clock second. A single update never gains weight.

    Empty intervals are retained as null, not zero. Server time is authoritative.
    Pauses and provider waits remain visible in elapsed conversation time.
    """
    point = dict(t=elapsed(feedback, now), **summary(votes))
    line = feedback['timeline']
    if line and int(line[-1]['t']) == int(point['t']):
        line[-1] = point
    else:
        line.append(point)
    return point


def set_rating(feedback, votes, uid, value, sequence, now):
    if type(sequence) is not int or not 0 <= sequence <= 9007199254740991:
        raise ValueError('Invalid rating sequence.')
    if value is not None and (type(value) is not int or not 0 <= value <= 100):
        raise ValueError('Rating must be a whole number from 0 to 100.')
    old = feedback['sequences'].get(uid, -1)
    if sequence < old:
        raise ValueError('A newer rating was already received. Refresh before adjusting again.')
    if sequence == old:
        if votes.get(uid) != value:
            raise ValueError('A rating sequence cannot be reused with different content.')
        return False
    if uid not in feedback['sequences'] and len(feedback['sequences']) >= 2000:
        raise ValueError('This round has reached its audience capacity.')
    feedback['sequences'][uid] = sequence
    if value is None:
        votes.pop(uid, None)
    else:
        votes[uid] = value
    sample(feedback, votes, now)
    return True


def public_feedback(feedback, votes, now, include_graph=False, show_average=True):
    s = summary(votes)
    return dict(question=copy.deepcopy(feedback['question']),
                average=s['average'] if show_average else None,
                count=s['count'], elapsed=elapsed(feedback, now),
                ended=feedback['ended_at'] is not None,
                graph_revealed=feedback['graph_revealed'],
                timeline=copy.deepcopy(feedback['timeline']) if include_graph else [],
                markers=copy.deepcopy(feedback['markers']) if include_graph else [],
                minimum=s['minimum'] if include_graph else None,
                maximum=s['maximum'] if include_graph else None)
