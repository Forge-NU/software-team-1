-- Search results a page at a time, for endless scroll in Explore search.
-- Adds result_offset to search_locations. Dropped first, since a new parameter would
-- otherwise create a second overload next to the old function.

DROP FUNCTION IF EXISTS public.search_locations(text, double precision, double precision, integer);

-- Loads pg_trgm in this session, so the SET pg_trgm.* below is known to Postgres. Otherwise a
-- non-superuser (e.g. the hosted project's role) gets "permission denied to set parameter"
SELECT extensions.similarity('a', 'a');

CREATE FUNCTION public.search_locations(
    query text,
    -- Optional: the user's position. Used to rank equally good name matches by distance.
    lat double precision DEFAULT NULL,
    lon double precision DEFAULT NULL,
    result_limit integer DEFAULT 20,
    -- Results to skip, for the next page. The order is stable for a given query and position
    result_offset integer DEFAULT 0
)
RETURNS SETOF public.location
LANGUAGE plpgsql
STABLE
SET search_path = ''
   -- pg_trgm's default (0.6) misses one-letter typos ("libary" vs "Library" scores 0.5)
SET pg_trgm.word_similarity_threshold = '0.4'
AS $$
DECLARE
    q text := btrim(coalesce(query, ''));
    escaped text;
BEGIN
    -- Validate coordinates: both or neither, and in range
    IF num_nulls(lat, lon) = 1 THEN
        RAISE EXCEPTION 'Invalid coordinates: lat and lon must be given together.';
    END IF;
    IF lat IS NOT NULL AND (lat < -90.0 OR lat > 90.0) THEN
        RAISE EXCEPTION 'Invalid latitude: %. Must be between -90 and 90 degrees.', lat;
    END IF;
    IF lon IS NOT NULL AND (lon < -180.0 OR lon > 180.0) THEN
        RAISE EXCEPTION 'Invalid longitude: %. Must be between -180 and 180 degrees.', lon;
    END IF;
    -- Validate result_limit and query length
    IF result_limit IS NULL OR result_limit <= 0 OR result_limit > 50 THEN
        RAISE EXCEPTION 'Invalid result_limit: %. Must be between 1 and 50.', result_limit;
    END IF;
    IF result_offset IS NULL OR result_offset < 0 OR result_offset > 1000 THEN
        RAISE EXCEPTION 'Invalid result_offset: %. Must be between 0 and 1000.', result_offset;
    END IF;
    IF length(q) > 100 THEN
        RAISE EXCEPTION 'Invalid query: must be at most 100 characters.';
    END IF;
    -- An empty query has no results
    IF q = '' THEN
        RETURN;
    END IF;

    -- Escape LIKE wildcards so the query is matched literally (same as nearby_locations)
    escaped := replace(replace(replace(lower(q), '\', '\\'), '%', '\%'), '_', '\_');

    RETURN QUERY
    WITH query_point AS (
        SELECT CASE WHEN lat IS NULL THEN NULL ELSE
            extensions.ST_SetSRID(extensions.ST_MakePoint(lon, lat), 4326)::extensions.geography
        END AS point
    ),
    ranked AS (
        SELECT
            loc.location_id,
            -- Name match quality first: 1 = the name starts with the query, 2 = a later word
            -- does, 3 = the name contains it, 4 = only a fuzzy match (typos)
            CASE
                WHEN lower(loc.name) LIKE escaped || '%' THEN 1
                WHEN lower(loc.name) LIKE '% ' || escaped || '%' THEN 2
                WHEN lower(loc.name) LIKE '%' || escaped || '%' THEN 3
                ELSE 4
            END AS match_tier,
            extensions.word_similarity(q, loc.name) AS similarity,
            -- NULL when no coordinates were given
            loc.geo_location operator(extensions.<->) query_point.point AS distance_m
        FROM public.location loc
        CROSS JOIN query_point
        WHERE lower(loc.name) LIKE '%' || escaped || '%'
           OR q operator(extensions.<%) loc.name
    )
    SELECT loc.*
    FROM ranked r
    JOIN public.location loc ON loc.location_id = r.location_id
    ORDER BY
        r.match_tier,
        -- Among fuzzy matches, the closest spelling first
        CASE WHEN r.match_tier = 4 THEN -r.similarity END,
        -- Then nearest first, when coordinates were given
        r.distance_m NULLS LAST,
        loc.name,
        loc.location_id
    LIMIT result_limit
    OFFSET result_offset;
END
$$;

GRANT EXECUTE ON FUNCTION public.search_locations(text, double precision, double precision, integer, integer)
    TO anon, authenticated;
