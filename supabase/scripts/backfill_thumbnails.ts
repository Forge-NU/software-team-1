
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import sharp from 'npm:sharp@0.34.5'

const BUCKET = 'post-photos'
const THUMBNAIL_SIZE = 320
const MAX_THUMBNAIL_BYTES = 50_000
const MAX_ATTEMPTS = 8

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Missing Supabase environment variables.')
}

// Only allow local testing for now.
const hostname = new URL(supabaseUrl).hostname

if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
  throw new Error('Backfill is restricted to local Supabase.')
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

interface ExistingPhoto {
  photo_id: number
  storage_path: string
}

/**
 * Creates a JPEG thumbnail under 50 KB.
 */
async function generateThumbnail(
  data: ArrayBuffer
): Promise<Uint8Array> {
  let size = THUMBNAIL_SIZE
  let quality = 60

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const thumbnail = await sharp(new Uint8Array(data))
      .rotate()
      .resize({
        width: size,
        height: size,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality })
      .toBuffer()

    if (thumbnail.byteLength < MAX_THUMBNAIL_BYTES) {
      return thumbnail
    }

    quality = Math.max(20, quality - 10)
    size = Math.max(1, Math.floor(size * 0.8))
  }

  throw new Error('Could not generate thumbnail under 50 KB.')
}

/**
 * Generates and uploads a thumbnail for an existing photo.
 */
async function backfillPhoto(photo: ExistingPhoto): Promise<void> {
  const thumbnailPath = photo.storage_path.replace(
    /\.[^.]+$/,
    '-thumb.jpg'
  )

  if (thumbnailPath === photo.storage_path) {
    throw new Error('Invalid original photo path.')
  }

  // Download the original photo.
  const { data: original, error: downloadError } =
    await supabase.storage
      .from(BUCKET)
      .download(photo.storage_path)

  if (downloadError) throw downloadError

  // Generate the smaller image.
  const thumbnail = await generateThumbnail(
    await original.arrayBuffer()
  )

  // Upload the thumbnail without modifying the original.
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(thumbnailPath, thumbnail, {
      contentType: 'image/jpeg',
      upsert: true,
    })

  if (uploadError) throw uploadError

  // Save the thumbnail path in the database.
  const { error: updateError } = await supabase
    .from('post_photo')
    .update({ thumbnail_path: thumbnailPath })
    .eq('photo_id', photo.photo_id)
    .is('thumbnail_path', null)

  if (updateError) throw updateError

  console.log(
    `Photo ${photo.photo_id}: ${thumbnail.byteLength} bytes`
  )
}

/**
 * Processes existing photos that do not have thumbnails.
 */
async function backfillThumbnails(): Promise<void> {
  let lastId = 0
  let completed = 0
  let failed = 0

  while (true) {
    const { data: photos, error } = await supabase
      .from('post_photo')
      .select('photo_id, storage_path')
      .is('thumbnail_path', null)
      .gt('photo_id', lastId)
      .order('photo_id', { ascending: true })
      .limit(100)

    if (error) throw error

    if (!photos || photos.length === 0) break

    for (const photo of photos) {
      lastId = photo.photo_id

      try {
        await backfillPhoto(photo)
        completed++
      } catch (error) {
        failed++
        console.error(
          `Failed to process photo ${photo.photo_id}:`,
          error
        )
      }
    }
  }

  console.log('Backfill finished.')
  console.log(`Completed: ${completed}`)
  console.log(`Failed: ${failed}`)

  if (failed > 0) {
    Deno.exitCode = 1
  }
}

await backfillThumbnails()
