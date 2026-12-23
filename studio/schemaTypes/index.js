import {siteText} from './siteText'
import {gallery} from './gallery'
import {reviews} from './reviews'
import {customerReview} from './customerReview'

export const schemaTypes = [siteText, gallery, reviews, customerReview]

// Each of these is a single document (one Site Text, one Gallery, one Reviews list)
export const SINGLETONS = [
  {type: 'siteText', title: 'Site Text'},
  {type: 'gallery', title: 'Gallery'},
  {type: 'reviews', title: 'Reviews'},
]
