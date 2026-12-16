import express from 'express';
import mongoose from 'mongoose';
import Doctor from '../models/Doctor.js';
import CommunityQuestion from '../models/CommunityQuestion.js';
import {
  getSeoSitemapSlugs,
  slugToSearchQuery,
  getKeywordSuggestions,
  searchQueryToSlug
} from '../utils/doctorSearchKeywords.js';

const router = express.Router();

const STATIC_PUBLIC_PATHS = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/find-doctors', changefreq: 'daily', priority: '0.9' },
  { path: '/community', changefreq: 'daily', priority: '0.9' },
  { path: '/oviaan-ai', changefreq: 'weekly', priority: '0.9' },
  { path: '/order-online-medicine', changefreq: 'weekly', priority: '0.8' },
  { path: '/choose-plan', changefreq: 'monthly', priority: '0.8' },
  { path: '/register-organization', changefreq: 'monthly', priority: '0.8' },
  { path: '/register-pharmacy', changefreq: 'monthly', priority: '0.7' },
  { path: '/features/scheduling', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/documentation', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/patient-portal', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/health-records', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/billing', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/compliance', changefreq: 'monthly', priority: '0.7' },
  { path: '/features/tele-emergency', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/communications', changefreq: 'monthly', priority: '0.7' },
  { path: '/features/payments', changefreq: 'monthly', priority: '0.7' },
  { path: '/features/telehealth', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/clinical-notes', changefreq: 'monthly', priority: '0.8' },
  { path: '/features/family-pet-care', changefreq: 'monthly', priority: '0.7' },
  { path: '/features/partner-program', changefreq: 'monthly', priority: '0.7' },
  { path: '/services/doctor-profile', changefreq: 'monthly', priority: '0.8' },
  { path: '/services/ray', changefreq: 'monthly', priority: '0.8' },
  { path: '/services/reach', changefreq: 'monthly', priority: '0.8' },
  { path: '/about', changefreq: 'monthly', priority: '0.7' },
  { path: '/blog', changefreq: 'weekly', priority: '0.7' },
  { path: '/careers', changefreq: 'monthly', priority: '0.6' },
  { path: '/press', changefreq: 'monthly', priority: '0.6' },
  { path: '/contact', changefreq: 'monthly', priority: '0.7' },
  { path: '/privacy-policy', changefreq: 'yearly', priority: '0.4' },
  { path: '/terms-conditions', changefreq: 'yearly', priority: '0.4' },
  { path: '/cancellation-policy', changefreq: 'yearly', priority: '0.4' }
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function truncateText(text, maxLen = 155) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3).trim()}...`;
}

function applySeoMetaToHtml(html, {
  title,
  description,
  keywords,
  canonicalUrl,
  ogType = 'website',
  imageUrl,
  schemas = [],
  schemaIdPrefix = 'oviaan-seo-jsonld'
}) {
  let out = html;

  if (title) {
    out = out
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeXml(title)}</title>`)
      .replace(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`)
      .replace(/<meta\s+property="twitter:title"[^>]*>/i, `<meta property="twitter:title" content="${escapeHtmlAttr(title)}" />`);
  }

  if (description) {
    out = out
      .replace(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${escapeHtmlAttr(description)}" />`)
      .replace(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`)
      .replace(/<meta\s+property="twitter:description"[^>]*>/i, `<meta property="twitter:description" content="${escapeHtmlAttr(description)}" />`);
  }

  if (keywords) {
    out = out.replace(/<meta\s+name="keywords"[^>]*>/i, `<meta name="keywords" content="${escapeHtmlAttr(keywords)}" />`);
  }

  if (ogType) {
    out = out.replace(/<meta\s+property="og:type"[^>]*>/i, `<meta property="og:type" content="${escapeHtmlAttr(ogType)}" />`);
  }

  if (canonicalUrl) {
    out = out
      .replace(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`)
      .replace(/<meta\s+property="twitter:url"[^>]*>/i, `<meta property="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`);
  }

  if (imageUrl) {
    out = out
      .replace(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`)
      .replace(/<meta\s+property="twitter:image"[^>]*>/i, `<meta property="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`);
  }

  const headTags = [];
  if (canonicalUrl) {
    headTags.push(`<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`);
  }
  schemas.filter(Boolean).forEach((schema, idx) => {
    const id = idx === 0 ? schemaIdPrefix : `${schemaIdPrefix}-${idx}`;
    headTags.push(`<script id="${escapeHtmlAttr(id)}" type="application/ld+json">${safeJsonLd(schema)}</script>`);
  });

  if (headTags.length === 0) return out;
  return out.replace('</head>', `    ${headTags.join('\n    ')}\n  </head>`);
}

function buildLandingSeo(siteUrl) {
  const title = 'Oviaan | AI-Powered Clinic Management Software, Dental Software & Doctor Platform';
  const description = 'Oviaan is an all-in-one Clinic Management Software, Dental Clinic Software, and Doctor Practice Management Software with AI clinical notes, OPD billing, appointment booking, pharmacy, and patient care.';
  const keywords = 'Clinic Management Software, Dental Clinic Software, Doctor Practice Management Software, OPD Billing Software, Doctor Appointment Software, Healthcare Software India, Oviaan';
  const canonicalUrl = `${siteUrl}/`;

  return {
    title,
    description,
    keywords,
    canonicalUrl,
    imageUrl: `${siteUrl}/logo.png`,
    schemaIdPrefix: 'landing-software-jsonld',
    schemas: [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Oviaan Clinic & Doctor Practice Management Software',
        alternateName: ['Clinic Management Software', 'Dental Clinic Software', 'Doctor Practice Management Software'],
        applicationCategory: 'MedicalApplication',
        operatingSystem: 'Web, Android',
        url: canonicalUrl,
        description,
        featureList: [
          'Clinic Management Software',
          'Dental Clinic Software',
          'Doctor Practice Management Software',
          'AI Clinical Notes & Prescriptions',
          'OPD & Dental Billing with GST Invoices',
          'Online Doctor Appointment Booking',
          'Medical Pharmacy & Inventory Management'
        ],
        publisher: {
          '@type': 'Organization',
          name: 'Oviaan',
          url: canonicalUrl,
          logo: `${siteUrl}/logo.png`
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Oviaan',
        url: canonicalUrl,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${siteUrl}/find-doctors?query={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      }
    ]
  };
}

function buildFindDoctorsSeo(req, siteUrl) {
  const reqPath = req.path || '';
  const parts = reqPath.split('/').filter(Boolean);
  const seoSlug = parts.length >= 2 ? parts[1] : '';
  const queryFromParams = (req.query?.query || req.query?.speciality || '').trim();
  const city = (req.query?.location || '').trim();
  const activeQuery = queryFromParams || (seoSlug ? slugToSearchQuery(seoSlug) : '');

  const displayTopic = activeQuery || 'Best Doctors & Specialists near me';
  const title = activeQuery
    ? `${displayTopic}${city && !activeQuery.toLowerCase().includes(city.toLowerCase()) ? ` in ${city}` : ''} | Book Appointment - Oviaan`
    : `Find Doctors${city ? ` in ${city}` : ' Near Me'} | Book Verified Specialists - Oviaan`;

  const description = `Book instant appointments for ${displayTopic}${city ? ` in ${city}` : ''}. Compare doctor experience, fees, patient reviews, and available clinic slots on Oviaan.`;
  const related = getKeywordSuggestions(activeQuery, 12);
  const keywords = Array.from(new Set([displayTopic, ...related, 'book doctor appointment online', 'Oviaan'])).join(', ');

  const effectiveSlug = activeQuery ? (seoSlug || searchQueryToSlug(activeQuery)) : '';
  const canonicalUrl = effectiveSlug
    ? `${siteUrl}/find-doctors/${effectiveSlug}${city ? `?location=${encodeURIComponent(city)}` : ''}`
    : `${siteUrl}/find-doctors${city ? `?location=${encodeURIComponent(city)}` : ''}`;

  return {
    title,
    description,
    keywords,
    canonicalUrl,
    imageUrl: `${siteUrl}/logo.png`,
    schemaIdPrefix: 'find-doctors-jsonld',
    schemas: [
      {
        '@context': 'https://schema.org',
        '@type': 'MedicalWebPage',
        name: title,
        description,
        url: canonicalUrl,
        about: {
          '@type': 'MedicalSpecialty',
          name: activeQuery || 'Healthcare & Medical Specialists'
        }
      }
    ]
  };
}

async function buildCommunitySeo(req, siteUrl) {
  const reqPath = req.path || '';
  const match = reqPath.match(/^\/community\/q\/([^/]+)/i);

  if (match && match[1]) {
    const rawSlug = decodeURIComponent(match[1]).trim();
    try {
      const q = await CommunityQuestion.findOne({ slug: rawSlug, status: { $ne: 'hidden' } })
        .select('slug title description category helpfulCount replies createdAt updatedAt')
        .lean();

      if (q) {
        const replies = Array.isArray(q.replies) ? q.replies : [];
        const sortedReplies = [...replies].sort((a, b) => (b.helpfulCount || 0) - (a.helpfulCount || 0));
        const canonicalUrl = `${siteUrl}/community/q/${encodeURIComponent(q.slug)}`;
        const title = `${q.title} | Doctor Answers - Oviaan Community`;
        const replySuffix = replies.length > 0
          ? ` ${replies.length} verified doctor ${replies.length === 1 ? 'reply' : 'replies'} on Oviaan Community.`
          : ' Ask verified doctors or consult Oviaan AI.';
        const description = truncateText(`${q.description}${replySuffix}`, 158);

        const formatAnswer = (r) => ({
          '@type': 'Answer',
          text: r.message,
          upvoteCount: r.helpfulCount || 0,
          dateCreated: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
          author: {
            '@type': 'Person',
            name: r.doctorName || 'Verified Doctor',
            ...(r.specialization ? { jobTitle: r.specialization } : {})
          }
        });

        const qaMainEntity = {
          '@type': 'Question',
          name: q.title,
          text: q.description,
          answerCount: replies.length,
          upvoteCount: q.helpfulCount || 0,
          dateCreated: q.createdAt ? new Date(q.createdAt).toISOString() : undefined
        };
        if (sortedReplies.length > 0) {
          qaMainEntity.acceptedAnswer = formatAnswer(sortedReplies[0]);
          if (sortedReplies.length > 1) {
            qaMainEntity.suggestedAnswer = sortedReplies.slice(1, 10).map(formatAnswer);
          }
        }

        return {
          title,
          description,
          keywords: `${q.category || 'Health'}, ask a doctor, doctor answers, ${q.title}, Oviaan Community`,
          canonicalUrl,
          imageUrl: `${siteUrl}/logo.png`,
          schemaIdPrefix: 'community-qapage-jsonld',
          schemas: [
            {
              '@context': 'https://schema.org',
              '@type': 'QAPage',
              url: canonicalUrl,
              mainEntity: qaMainEntity
            }
          ]
        };
      }
    } catch (err) {
      console.error('Community SEO lookup fallback:', err.message);
    }
  }

  const canonicalUrl = `${siteUrl}/community`;
  const title = 'Oviaan Community | Ask Verified Doctors Health & Dental Questions Free';
  const description = 'Ask health, dental, skin, child care, or wellness questions anonymously or with WhatsApp login and get answers from verified doctors on Oviaan Community.';
  return {
    title,
    description,
    keywords: 'ask a doctor free, medical Q&A, dental questions, verified doctors online, Oviaan Community',
    canonicalUrl,
    imageUrl: `${siteUrl}/logo.png`,
    schemaIdPrefix: 'community-jsonld',
    schemas: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl
      }
    ]
  };
}

async function buildDoctorProfileSeo(req, siteUrl) {
  const reqPath = req.path || '';
  const match = reqPath.match(/^\/doctor\/([^/]+)/i);
  const rawId = match?.[1] ? decodeURIComponent(match[1]).trim() : '';
  const canonicalUrl = `${siteUrl}/doctor/${encodeURIComponent(rawId)}`;

  if (rawId) {
    try {
      const orConditions = mongoose.Types.ObjectId.isValid(rawId)
        ? [{ doctorId: rawId }, { _id: rawId }]
        : [{ doctorId: rawId }];

      const doc = await Doctor.findOne({
        $or: orConditions,
        status: { $in: ['Active', 'Verified'] }
      })
        .select('doctorId name specialization designation department qualification experience fee clinicName address addressInfo serviceLocation photo bio about')
        .lean();

      if (doc) {
        const displayName = /^dr\.?\s/i.test(doc.name || '') ? doc.name : `Dr. ${doc.name || 'Specialist'}`;
        const spec = doc.specialization || doc.designation || doc.department || 'Medical Specialist';
        const city = doc.addressInfo?.city || doc.serviceLocation?.address?.city || '';
        const state = doc.addressInfo?.state || doc.serviceLocation?.address?.state || '';
        const clinic = doc.clinicName || doc.serviceLocation?.practiceName || '';
        const isDentist = /dent/i.test(`${doc.specialization || ''} ${doc.designation || ''} ${doc.department || ''}`);
        const schemaType = isDentist ? 'Dentist' : 'Physician';

        const title = `${displayName} - ${spec}${city ? ` in ${city}` : ''} | Book Appointment - Oviaan`;
        const expText = doc.experience ? ` with ${doc.experience} years of experience` : '';
        const clinicText = clinic ? ` at ${clinic}` : '';
        const cityText = city ? ` in ${city}` : '';
        const description = truncateText(
          `Book an online appointment with ${displayName}, ${spec}${expText}${clinicText}${cityText}. View consultation fees, timings, and clinic details on Oviaan.`,
          160
        );

        const photoUrl = doc.photo
          ? (/^https?:\/\//i.test(doc.photo) ? doc.photo : `${siteUrl}${doc.photo.startsWith('/') ? '' : '/'}${doc.photo}`)
          : `${siteUrl}/logo.png`;

        const profileSchema = {
          '@context': 'https://schema.org',
          '@type': schemaType,
          name: displayName,
          medicalSpecialty: spec,
          url: canonicalUrl,
          description: doc.bio || doc.about || description,
          image: photoUrl
        };

        if (clinic) {
          profileSchema.worksFor = {
            '@type': 'MedicalClinic',
            name: clinic
          };
        }

        if (city || doc.address) {
          profileSchema.address = {
            '@type': 'PostalAddress',
            ...(doc.address ? { streetAddress: doc.address } : {}),
            ...(city ? { addressLocality: city } : {}),
            ...(state ? { addressRegion: state } : {}),
            addressCountry: doc.addressInfo?.country || 'IN'
          };
        }

        if (doc.fee && Number(doc.fee) > 0) {
          profileSchema.priceRange = `₹${doc.fee}`;
        }

        return {
          title,
          description,
          keywords: `${displayName}, ${spec}${city ? `, ${spec} in ${city}` : ''}${clinic ? `, ${clinic}` : ''}, book doctor appointment, Oviaan`,
          canonicalUrl,
          ogType: 'profile',
          imageUrl: photoUrl,
          schemaIdPrefix: 'doctor-profile-jsonld',
          schemas: [profileSchema]
        };
      }
    } catch (err) {
      console.error('Doctor profile SEO lookup fallback:', err.message);
    }
  }

  return {
    title: 'Doctor Profile & Online Appointment Booking | Oviaan',
    description: 'View verified doctor qualifications, clinic timings, consultation fees, and book instant appointments on Oviaan.',
    canonicalUrl,
    imageUrl: `${siteUrl}/logo.png`
  };
}

function buildOviaanAiSeo(siteUrl) {
  const canonicalUrl = `${siteUrl}/oviaan-ai`;
  const title = 'Oviaan AI | Free AI Health Assistant & Verified Doctor Recommendations';
  const description = 'Ask Oviaan AI instant questions about symptoms, dental care, treatments, and general health, and get matched with verified doctors on Oviaan.';

  return {
    title,
    description,
    keywords: 'Oviaan AI, AI health assistant, medical AI chat, dental symptom checker, verified doctor recommendations, Oviaan',
    canonicalUrl,
    imageUrl: `${siteUrl}/logo.png`,
    schemaIdPrefix: 'oviaan-ai-jsonld',
    schemas: [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Oviaan AI Health Assistant',
        applicationCategory: 'HealthApplication',
        operatingSystem: 'Web',
        url: canonicalUrl,
        description,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR'
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'MedicalWebPage',
        name: title,
        description,
        url: canonicalUrl
      }
    ]
  };
}

function getSiteOrigin(req) {
  if (process.env.PUBLIC_SITE_URL) {
    return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
  }
  const host = req.get('host');
  if (host && !host.includes('localhost')) {
    return `${req.protocol}://${host}`;
  }
  return 'https://www.oviaan.com';
}

/**
 * Dynamic sitemap.xml with static pages, Find Doctors SEO keyword slugs,
 * and active/verified doctor public profiles.
 */
router.get('/sitemap.xml', async (req, res) => {
  try {
    const siteUrl = getSiteOrigin(req);
    const urls = [];

    for (const item of STATIC_PUBLIC_PATHS) {
      urls.push({
        loc: `${siteUrl}${item.path}`,
        changefreq: item.changefreq,
        priority: item.priority
      });
    }

    const seoSlugs = getSeoSitemapSlugs();
    for (const slug of seoSlugs) {
      urls.push({
        loc: `${siteUrl}/find-doctors/${slug}`,
        changefreq: 'daily',
        priority: '0.85'
      });
    }

    const activeDoctors = await Doctor.find({
      status: { $in: ['Active', 'Verified'] },
      doctorId: { $exists: true, $ne: '' }
    })
      .select('doctorId updatedAt')
      .lean();

    for (const doc of activeDoctors) {
      urls.push({
        loc: `${siteUrl}/doctor/${encodeURIComponent(doc.doctorId)}`,
        lastmod: doc.updatedAt ? new Date(doc.updatedAt).toISOString().split('T')[0] : undefined,
        changefreq: 'weekly',
        priority: '0.8'
      });
    }

    const publicQuestions = await CommunityQuestion.find({ status: { $ne: 'hidden' } })
      .select('slug updatedAt')
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();

    for (const q of publicQuestions) {
      urls.push({
        loc: `${siteUrl}/community/q/${encodeURIComponent(q.slug)}`,
        lastmod: q.updatedAt ? new Date(q.updatedAt).toISOString().split('T')[0] : undefined,
        changefreq: 'daily',
        priority: '0.85'
      });
    }

    const xmlItems = urls
      .map(u => {
        const lastmodTag = u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : '';
        return `  <url>\n    <loc>${escapeXml(u.loc)}</loc>${lastmodTag}\n    <changefreq>${escapeXml(u.changefreq)}</changefreq>\n    <priority>${escapeXml(u.priority)}</priority>\n  </url>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>`;

    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch (err) {
    console.error('Error generating sitemap.xml:', err);
    res.status(500).send('Unable to generate sitemap');
  }
});

/**
 * Dynamic robots.txt pointing crawlers to /sitemap.xml.
 */
router.get('/robots.txt', (req, res) => {
  const siteUrl = getSiteOrigin(req);
  const robots = [
    'User-agent: *',
    'Allow: /',
    '',
    'Disallow: /superadmin',
    'Disallow: /admin-dashboard',
    'Disallow: /admin-profile-page',
    'Disallow: /admin/',
    'Disallow: /organization-dashboard',
    'Disallow: /organization/',
    'Disallow: /receptionist',
    'Disallow: /patient-dashboard',
    'Disallow: /patient/orders',
    'Disallow: /pharmacy/',
    'Disallow: /whatsapp-credits',
    'Disallow: /booking/',
    'Disallow: /payment',
    'Disallow: /login',
    'Disallow: /api/',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`
  ].join('\n');

  res.header('Content-Type', 'text/plain; charset=utf-8');
  res.send(robots);
});

/**
 * Injects route-specific <title>, <meta>, canonical link, and JSON-LD schema
 * into index.html for public routes so search engine crawlers receive rich
 * metadata and structured data immediately on first crawl.
 */
export async function injectSeoMeta(html, req) {
  const reqPath = req.path || '/';
  const siteUrl = getSiteOrigin(req);

  if (reqPath === '/' || reqPath === '/index.html') {
    return applySeoMetaToHtml(html, buildLandingSeo(siteUrl));
  }

  if (reqPath.startsWith('/find-doctors')) {
    return applySeoMetaToHtml(html, buildFindDoctorsSeo(req, siteUrl));
  }

  if (reqPath === '/community' || reqPath.startsWith('/community/q/')) {
    const seoData = await buildCommunitySeo(req, siteUrl);
    return applySeoMetaToHtml(html, seoData);
  }

  if (reqPath.startsWith('/doctor/')) {
    const seoData = await buildDoctorProfileSeo(req, siteUrl);
    return applySeoMetaToHtml(html, seoData);
  }

  if (reqPath === '/oviaan-ai') {
    return applySeoMetaToHtml(html, buildOviaanAiSeo(siteUrl));
  }

  const normalizedPath = reqPath.replace(/\/+$/, '') || '/';
  return applySeoMetaToHtml(html, {
    canonicalUrl: `${siteUrl}${normalizedPath}`,
    imageUrl: `${siteUrl}/logo.png`
  });
}

export const injectFindDoctorsSeoMeta = injectSeoMeta;

export default router;
