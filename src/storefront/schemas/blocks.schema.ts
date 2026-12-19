import { z } from 'zod';

/**
 * Shared block schemas reused across `landing.json` and `enlaces.json`.
 *
 * Centralizing `video` and `banner` eliminates schema drift between both
 * config-driven block pages while keeping optional fields backward-compatible.
 */

export const sharedVideoBlockSchema = z
  .object({
    id: z.string(),
    type: z.literal('video'),
    enabled: z.boolean().optional(),
    layout: z.string().optional(),
    title: z.string().optional(),
    provider: z.string(),
    video_id: z.string().optional(),
    src: z.string().optional(),
    src_webm: z.string().optional(),
    poster: z.string().nullable().optional(),
    aspect: z.enum(['16:9', '9:16', '1:1', '4:5']).optional(),
    autoplay: z.boolean().optional(),
    muted: z.boolean().optional(),
    loop: z.boolean().optional(),
    controls: z.boolean().optional(),
    caption: z.string().optional(),
  })
  .strict();

export const sharedBannerBlockSchema = z
  .object({
    id: z.string(),
    type: z.literal('banner'),
    enabled: z.boolean().optional(),
    layout: z.string().optional(),
    image_url: z.string().nullable().optional(),
    image: z.string().nullable().optional(),
    alt: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    min_height: z.string().optional(),
    accent: z.string().optional(),
    cta_label: z.string().optional(),
    cta_href: z.string().optional(),
    cta_message: z.string().optional(),
    cta_target: z.string().optional(),
  })
  .strict();
