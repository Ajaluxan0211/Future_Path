import { Router } from 'express'

export const REVIEW_UNAVAILABLE_RESPONSE = Object.freeze({
  success: false,
  code: 'REVIEWS_UNAVAILABLE',
  message: 'Agency reviews are temporarily unavailable while moderation is being prepared.',
})

const router = Router()

function reviewsUnavailable(_req, res) {
  return res.status(503).json(REVIEW_UNAVAILABLE_RESPONSE)
}

// Public review retrieval and submission are disabled until moderation exists.
// No review database query or mutation is reachable through these routes.
router.get('/agencies/:agencyId', reviewsUnavailable)
router.post('/agencies/:agencyId', reviewsUnavailable)

export default router
