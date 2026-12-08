import { supabase } from "./supabase";

const BUCKET = "post-photos";
const SIGNED_URL_SECONDS = 60 * 60;

/**
 * Returns signed thumbnail URLs using the original photo paths.
 * Photos without thumbnails are skipped.
 */
export async function signedThumbnailUrls(
    paths: string[],
): Promise<Map<string, string>> {
    const originals = [...new Set(paths)];
    const result = new Map<string, string>();

    for (let i = 0; i < originals.length; i += 50) {
        const { data, error } = await supabase
            .from("post_photo")
            .select("storage_path, thumbnail_path")
            .in("storage_path", originals.slice(i, i + 50));

        if (error) throw error;

        const pairs = (data ?? []).flatMap((row) =>
            row.thumbnail_path
                ? [{
                    original: row.storage_path,
                    thumbnail: row.thumbnail_path,
                }]
                : []
        );

        if (!pairs.length) continue;

        const { data: signed, error: signError } = await supabase.storage
            .from(BUCKET)
            .createSignedUrls(
                [...new Set(pairs.map((pair) => pair.thumbnail))],
                SIGNED_URL_SECONDS,
            );

        if (signError) throw signError;

        const urls = new Map(
            (signed ?? []).map((item) => [
                item.path,
                item.signedUrl,
            ]),
        );

        for (const pair of pairs) {
            const url = urls.get(pair.thumbnail);

            if (url) {
                result.set(pair.original, url);
            }
        }
    }

    return result;
}
