import { randomUUID } from 'expo-crypto'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { supabase } from './supabase'

// Profile pictures live in the public avatars bucket, under each user's own folder.
// Every upload gets a new filename, so a new picture always has a new URL and caches never go stale.
const BUCKET = 'avatars'
/** Avatars never show larger than this, so there's no point uploading more pixels. */
const AVATAR_SIZE = 512
const JPEG_QUALITY = 0.8

/** The public URL for a path in the avatars bucket, or null when there's no picture. No network call. */
export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

async function currentUserId(): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('You are signed out. Sign in again to continue.')
  return user.id
}

async function currentAvatarPath(userId: string): Promise<string | null> {
  const { data, error } = await supabase.from('users').select('avatar_path').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data?.avatar_path ?? null
}

/** Deleting the old file is cleanup: if it fails, the new picture is still saved. */
async function removeFile(path: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) console.error('Failed to delete old profile picture', error)
}

/**
 * Shrinks the picked image to a 512px JPEG, uploads it and makes it your profile picture.
 * Returns the new public URL. If saving fails, nothing changes and the upload is removed.
 */
export async function uploadAvatar(uri: string): Promise<string> {
  const userId = await currentUserId()
  const previous = await currentAvatarPath(userId)

  const context = ImageManipulator.manipulate(uri)
  context.resize({ width: AVATAR_SIZE })
  const image = await context.renderAsync()
  const resized = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG })
  const data = await (await fetch(resized.uri)).arrayBuffer()

  const path = `${userId}/${randomUUID()}.jpg`
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, data, {
    contentType: 'image/jpeg',
    upsert: false,
  })
  if (uploadError) throw uploadError

  const { error } = await supabase.from('users').update({ avatar_path: path }).eq('user_id', userId)
  if (error) {
    await removeFile(path)
    throw error
  }

  if (previous) await removeFile(previous)
  return avatarUrl(path)!
}

/** Goes back to the initial. */
export async function removeAvatar(): Promise<void> {
  const userId = await currentUserId()
  const previous = await currentAvatarPath(userId)
  if (!previous) return

  const { error } = await supabase.from('users').update({ avatar_path: null }).eq('user_id', userId)
  if (error) throw error
  await removeFile(previous)
}
