/**
 * Learner-submitted reports of incorrect content (wrong translation, bad
 * example, broken exercise, ...). Distinct from stores/mistakes.ts, which
 * tracks the learner's OWN writing errors — this tracks errors in the
 * app's content itself.
 */

export type ContentReportCategory =
    | 'translation'
    | 'meaning'
    | 'example'
    | 'grammar'
    | 'vocabulary'
    | 'exercise'
    | 'technical'
    | 'unnatural'
    | 'audio'
    | 'other'

export interface ContentReportCategoryOption {
    value: ContentReportCategory
    label: string
}

export const CONTENT_REPORT_CATEGORIES: ContentReportCategoryOption[] = [
    { value: 'translation', label: 'ترجمهٔ فارسی نادرست است' },
    { value: 'meaning', label: 'معنی یا توضیح نادرست است' },
    { value: 'example', label: 'مثال نامناسب یا نادرست است' },
    { value: 'grammar', label: 'توضیح گرامری نادرست است' },
    { value: 'vocabulary', label: 'انتخاب واژه نادرست یا نامناسب است' },
    { value: 'exercise', label: 'تمرین یا سؤال دارای اشکال است' },
    { value: 'technical', label: 'توضیح فنی نادرست است' },
    { value: 'unnatural', label: 'انگلیسی غیرطبیعی یا نچرال نیست' },
    { value: 'audio', label: 'مشکل در تلفظ یا صدا' },
    { value: 'other', label: 'مورد دیگر' },
]

export interface ContentReport {
    id: string
    createdAt: number
    category: ContentReportCategory
    description: string
    route: string
    /** Stable identifier for the reported content (word id, topic id, exercise id, ...). */
    contentId: string
    /** Human-readable label for the reported content, shown back to the learner and in the report. */
    contentLabel: string
    /** Which kind of surface this came from, e.g. 'vocabulary', 'grammar-explanation', 'exercise'. */
    contentContext: string
}
