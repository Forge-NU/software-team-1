import { supabase } from './supabase'
import { getPostsPageForLocation, type Post, type PostPage, type PostPageOptions } from './posts'

/** 0 stands for removing a vote, other two are upvoting or downvoting */
export type VoteValue = 1 | -1 | 0

export interface VoteSummary {
  upvotes: number
  downvotes: number
  score: number
  myVote: 1 | -1 | null
}

export type PostWithVotes = Post & { votes: VoteSummary }

export const EMPTY_VOTES: VoteSummary = { upvotes: 0, downvotes: 0, score: 0, myVote: null }

/** Maps the columns of a post_vote_summary row. */
export function voteSummaryFromRow(row: {
  upvotes?: number | null
  downvotes?: number | null
  vote_score?: number | null
  my_vote?: number | null
}): VoteSummary {
  return {
    upvotes: row.upvotes ?? 0,
    downvotes: row.downvotes ?? 0,
    score: row.vote_score ?? 0,
    myVote: row.my_vote === 1 ? 1 : row.my_vote === -1 ? -1 : null,
  }
}

/**
 * What tapping up (1) or down (-1) does: tapping your current vote removes it, otherwise it
 * switches to the new one. Returns the value to send to setVote and the counts to show right away.
 */
export function toggleVote(votes: VoteSummary, selected: 1 | -1): { value: VoteValue; votes: VoteSummary } {
  const value: VoteValue = votes.myVote === selected ? 0 : selected
  let { upvotes, downvotes } = votes
  if (votes.myVote === 1) upvotes -= 1
  if (votes.myVote === -1) downvotes -= 1
  if (value === 1) upvotes += 1
  if (value === -1) downvotes += 1
  return {
    value,
    votes: { upvotes, downvotes, score: upvotes - downvotes, myVote: value === 0 ? null : value },
  }
}

/** Cast (1 / -1), change, or remove (0) a vote. Voting the same way twice never double-counts. */
export async function setVote(postId: number, value: VoteValue): Promise<void> {
  const { error } = await supabase.rpc('cast_vote', { p_post_id: postId, p_value: value })
  if (error) throw error
}

/**
 * Vote summaries for every post at a spot. Spot Detail now gets votes with each page
 * from getPostsWithVotes, so this is kept only for anything still using it.
 */
export async function getVotesForLocation(locationId: number): Promise<Map<number, VoteSummary>> {
  const { data, error } = await supabase
    .from('post_vote_summary')
    .select('post_id, upvotes, downvotes, vote_score, my_vote')
    .eq('location_id', locationId)
  if (error) throw error

  const summaries = new Map<number, VoteSummary>()
  for (const row of data ?? []) summaries.set(row.post_id, voteSummaryFromRow(row))
  return summaries
}

/**
 * One page of a spot's posts with their votes, in one request.
 * Pass `nextCursor` back as `cursor` to load the next page.
 */
export async function getPostsWithVotes(
  locationId: number,
  options: PostPageOptions = {},
): Promise<PostPage<PostWithVotes>> {
  const page = await getPostsPageForLocation(locationId, options)
  return {
    posts: page.posts.map(({ vote_row, ...post }) => ({ ...post, votes: voteSummaryFromRow(vote_row) })),
    nextCursor: page.nextCursor,
  }
}