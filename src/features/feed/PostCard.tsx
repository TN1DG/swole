import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, TextField, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import { formatDuration } from '../../../convex/fitness'
import { LIMITS } from '../../../convex/validation'
import { formatWorkoutDate } from '../../lib/dates'
import { errorMessage } from '../../lib/errors'
import { postLink, shareLink } from '../../lib/shareLink'
import { useWeightUnit } from '../../lib/useWeightUnit'
import { Avatar } from '../../components/Avatar'
import { GlassTile } from '../../components/GlassTile'
import { StoredImage } from '../../components/StoredImage'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { corner, tokens } from '../../theme/tokens'
import { ChatIcon, HeartFilledIcon, HeartOutlineIcon, LinkIcon, RepostIcon, TrophyIcon } from '../../components/icons'

export type FeedPost = FunctionReturnType<typeof api.feed.friendsFeed>['posts'][number]

type WorkoutSnapshot = {
  workoutName: string | null
  durationMs: number | null
  volumeKg: number | null
  setCount: number | null
  prCount: number | null
  exerciseNames: string[]
}

export function StatLine({ post: p }: { post: WorkoutSnapshot }) {
  const { formatWeightWithUnit } = useWeightUnit()
  if (p.workoutName === null) return null
  return (
    <>
      <Typography sx={{ mt: 1, fontWeight: 600 }}>{p.workoutName}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {p.durationMs !== null && `${formatDuration(p.durationMs)} · `}
        {formatWeightWithUnit(p.volumeKg ?? 0)} · {p.setCount ?? 0} sets
        {(p.prCount ?? 0) > 0 && (
          <>
            {' · '}
            <TrophyIcon color="var(--color-pr)" label="Records" /> {p.prCount}
          </>
        )}
      </Typography>
      {p.exerciseNames.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
          {p.exerciseNames.slice(0, 4).join(' · ')}
          {p.exerciseNames.length > 4 && ` +${p.exerciseNames.length - 4} more`}
        </Typography>
      )}
    </>
  )
}

/**
 * One post in the feed. Everything shown here comes off the post row itself
 * — the workout stats are a snapshot taken when it was published, so this
 * never fetches a workout.
 */
export function PostCard({ post }: { post: FeedPost }) {
  const toggleLike = useMutation(api.feed.toggleLike)
  const repost = useMutation(api.feed.repost)
  const deletePost = useMutation(api.feed.deletePost)
  const reportPost = useMutation(api.feed.reportPost)
  const blockUser = useMutation(api.feed.blockUser)

  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editCaption = useMutation(api.feed.editCaption)
  // The caption being edited; null while closed.
  const [captionDraft, setCaptionDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)

  async function sharePost() {
    const result = await shareLink({
      url: postLink(post._id),
      title: `${post.author.displayName} on Swole`,
      ...(post.caption ? { text: post.caption } : {}),
    })
    if (result === 'copied') {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    }
  }

  async function run(action: () => Promise<unknown>) {
    setError(null)
    setMenuAnchor(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong.'))
    }
  }

  const original = post.repostOf

  return (
    <GlassTile sx={{ p: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Avatar src={post.author.avatarUrl} name={post.author.displayName} size={36} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontWeight: 600 }}>
            {post.author.displayName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {formatWorkoutDate(post.createdAt)}
            {post.visibility === 'friends' && ' · Friends only'}
          </Typography>
        </Box>
        <IconButton
          aria-label="Post options"
          size="small"
          sx={{ flexShrink: 0, color: 'text.secondary' }}
          onClick={(e) => setMenuAnchor(e.currentTarget)}
        >
          ⋯
        </IconButton>
      </Box>

      {post.caption && (
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {post.caption}
        </Typography>
      )}

      {post.photoUrl && (
        <StoredImage
          src={post.photoUrl}
          width={post.photoWidth}
          height={post.photoHeight}
          sx={{ mt: 1 }}
        />
      )}

      {original === null ? (
        <StatLine post={post} />
      ) : !original.available ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontStyle: 'italic' }}>
          This post is no longer available.
        </Typography>
      ) : (
        // Quote-tweet layout. Never nests further: repost() collapses the
        // chain, so the embed is always the true original.
        <Box sx={{ mt: 1, p: 1.5, borderRadius: corner(12), border: `1px solid ${tokens.borderGlass}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Avatar src={original.author.avatarUrl} name={original.author.displayName} size={24} />
            <Typography noWrap variant="body2" sx={{ minWidth: 0, fontWeight: 600 }}>
              {original.author.displayName}
            </Typography>
          </Box>
          {original.caption && (
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {original.caption}
            </Typography>
          )}
          {original.photoUrl && (
            <StoredImage
              src={original.photoUrl}
              width={original.photoWidth}
              height={original.photoHeight}
              radius="8px"
              sx={{ mt: 1 }}
            />
          )}
          <StatLine post={original} />
        </Box>
      )}

      {error && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}

      <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Button
          size="small"
          color="inherit"
          sx={{ color: post.likedByMe ? 'primary.main' : 'text.secondary', minWidth: 0 }}
          onClick={() => void run(() => toggleLike({ postId: post._id }))}
        >
          {post.likedByMe ? <HeartFilledIcon label="Liked" /> : <HeartOutlineIcon label="Like" />}&nbsp;{post.likeCount}
        </Button>
        <Button
          component={Link}
          to={`/feed/${post._id}`}
          size="small"
          color="inherit"
          sx={{ color: 'text.secondary', minWidth: 0 }}
        >
          <ChatIcon label="Comments" />&nbsp;{post.commentCount}
        </Button>
        {/* Only public posts can be reposted — see convex/feed.ts:repost for
            why a friends-only repost cannot be made safe. */}
        {post.visibility === 'public' && !post.isMine && (
          <Button
            size="small"
            color="inherit"
            sx={{ color: 'text.secondary', minWidth: 0 }}
            onClick={() => void run(() => repost({ postId: post._id }))}
          >
            <RepostIcon label="Repost" />&nbsp;{post.repostCount}
          </Button>
        )}
        {/* Only public posts have a link worth sharing: a friends-only one
            previews as plain "Swole" and opens to nobody outside. */}
        {post.visibility === 'public' && (
          <Button
            size="small"
            color="inherit"
            aria-label="Share link to post"
            sx={{ color: 'text.secondary', minWidth: 0, ml: 'auto' }}
            onClick={() => void sharePost()}
          >
            {linkCopied ? (
              'Link copied'
            ) : (
              <>
                <LinkIcon />
                &nbsp;Share
              </>
            )}
          </Button>
        )}
      </Box>

      <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
        {post.isMine ? (
          [
            <MenuItem
              key="edit"
              onClick={() => {
                setMenuAnchor(null)
                setCaptionDraft(post.caption ?? '')
              }}
            >
              {post.caption ? 'Edit caption' : 'Add a caption'}
            </MenuItem>,
            <MenuItem
              key="delete"
              sx={{ color: 'error.main' }}
              onClick={() => {
                setMenuAnchor(null)
                setConfirmDelete(true)
              }}
            >
              Delete post
            </MenuItem>,
          ]
        ) : (
          [
            <MenuItem
              key="report"
              onClick={() =>
                void run(() => reportPost({ postId: post._id, reason: 'Reported from feed' }))
              }
            >
              Report post
            </MenuItem>,
            <MenuItem
              key="block"
              onClick={() => void run(() => blockUser({ userId: post.author.userId }))}
            >
              Block {post.author.displayName}
            </MenuItem>,
          ]
        )}
      </Menu>

      <Dialog
        open={captionDraft !== null}
        onClose={() => setCaptionDraft(null)}
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: corner(16) } } }}
      >
        <DialogTitle>Edit caption</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={2}
            maxRows={6}
            value={captionDraft ?? ''}
            onChange={(e) => setCaptionDraft(e.target.value)}
            placeholder="Say something about it"
            slotProps={{ htmlInput: { 'aria-label': 'Caption', maxLength: LIMITS.postCaptionMaxLength } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button color="inherit" onClick={() => setCaptionDraft(null)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              const caption = captionDraft ?? ''
              setCaptionDraft(null)
              void run(() => editCaption({ postId: post._id, caption }))
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this post?"
        description="Its likes, comments and any reposts of it go too. This can't be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => void run(() => deletePost({ postId: post._id }))}
      />
    </GlassTile>
  )
}
