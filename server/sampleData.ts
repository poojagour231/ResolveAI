import { ActivityEntry, ComplaintRecord, InternalNote } from '../src/types';

export function buildSampleSeedData(allocateId: () => string): {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
} {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();

  const samples: Array<Omit<ComplaintRecord, 'id'>> = [
    {
      title: 'Payment deducted twice for order #NS-84920 without confirmation',
      description:
        'I tried paying $342.00 for my laptop stand and monitor arm order #NS-84920 using my Visa card 30 minutes ago. The checkout page timed out, yet my bank app shows two pending/posted deductions of $342.00 each and I still have no confirmation email.',
      customer: {
        name: 'Rachel Vance',
        email: 'rachel.vance@example.com',
        orderId: 'NS-84920',
        attachmentRef: 'bank_statement_screenshot.png',
      },
      channel: 'Chat',
      category: 'Payment',
      aiUrgency: 'High',
      finalUrgency: 'Critical',
      priorityReason:
        'Immediate review required — Confirmed financial deduction or high-value billing impact; Policy escalation for duplicate payment without order confirmation.',
      priorityHistory: [
        {
          id: 'pch-demo-1a',
          fromUrgency: null,
          toUrgency: 'High',
          source: 'AI',
          reason: 'Sample pre-seeded triage classification',
          actor: 'Demo Seed',
          timestamp: minsAgo(22),
        },
        {
          id: 'pch-demo-1b',
          fromUrgency: 'High',
          toUrgency: 'Critical',
          source: 'Policy Engine',
          reason: 'Duplicate card deduction without order confirmation',
          actor: 'ResolveAI Policy Engine',
          timestamp: minsAgo(22),
        },
      ],
      sentiment: 'Negative',
      summary:
        'Customer reports two $342.00 card charges after a checkout timeout for order #NS-84920 with no order confirmation received.',
      keyIssues: [
        'Duplicate $342.00 payment deduction reported',
        'Checkout timeout during payment submission',
        'No order confirmation email received',
      ],
      detectedEntities: ['NS-84920', '$342.00', 'Visa card'],
      possibleRootCause:
        'Possible payment gateway retry or timeout mismatch between authorization capture and order creation.',
      missingInformation: ['Last 4 digits of Visa card', 'Bank transaction reference IDs'],
      recommendedAction:
        'Check payment gateway ledger for #NS-84920, verify whether duplicate authorization is pending or settled, and initiate reversal verification if confirmed.',
      assignedDepartment: 'Billing & Payments',
      assignedAgent: 'Devon Brooks',
      suggestedAgent: 'Devon Brooks',
      status: 'Open',
      escalationRequired: true,
      escalationStatus: 'Escalated',
      escalationReason: 'Duplicate payment deduction reported without confirmed order record.',
      escalationSource: 'Policy Engine',
      escalationHistory: [
        {
          id: 'esc-demo-1',
          status: 'Escalated',
          reason: 'Duplicate payment deduction reported without confirmed order record.',
          actor: 'ResolveAI Policy Engine',
          timestamp: minsAgo(22),
        },
      ],
      customerReplyDraft:
        'Hi Rachel, thank you for flagging this right away. We are checking our payment gateway records for order #NS-84920 to inspect the two $342.00 charges and confirm the order status. Could you share the transaction reference numbers from your bank statement if visible? We will update you as soon as our Billing team completes verification.',
      replyDraftStatus: 'Unreviewed',
      confidence: 0.91,
      duplicateSuggestions: [],
      diagnosis: {
        problemStatement:
          'Customer experienced a checkout timeout on order #NS-84920 and observes two $342.00 Visa charges with no order confirmation email.',
        customerIntent: 'Verify order #NS-84920 status and resolve the duplicate $342.00 deduction.',
        affectedFunctionality: 'Checkout payment authorization & order confirmation workflow',
        confirmedFacts: [
          'Order reference #NS-84920 and bank screenshot attachment supplied.',
          'Customer reports checkout timed out during Visa payment of $342.00.',
          'Two $342.00 deductions appear in customer banking app without confirmation email.',
        ],
        possibleCauses: [
          'Transient payment gateway timeout causing retry authorization hold.',
          'Capture completed on gateway while order-confirmation webhook failed.',
        ],
        rootCauseHypothesis:
          'Possible payment gateway retry or timeout mismatch between authorization capture and order creation.',
        supportingEvidence: ['NS-84920', '$342.00', 'checkout timed out', 'bank_statement_screenshot.png'],
        missingInformation: ['Last 4 digits of Visa card', 'Bank transaction reference IDs'],
        diagnosticQuestions: [
          'Do both charges show as Pending or has either posted/settled in your bank statement?',
          'Could you share the transaction reference IDs visible next to the two $342.00 entries?',
        ],
        recommendedInvestigationSteps: [
          'Inspect payment gateway authorization and capture log for order #NS-84920.',
          'Confirm whether order #NS-84920 reached fulfillment or failed validation.',
        ],
        confidenceEstimate: 0.91,
        confidenceLimitations:
          'AI-generated estimate based on intake text; live payment gateway logs have not been queried.',
        contradictions: [],
      },
      resolutionPlan: {
        customerFriendlyExplanation:
          'A checkout timeout can occasionally trigger a temporary duplicate authorization hold before order confirmation completes. Our Billing & Payments team needs to verify gateway records for #NS-84920 before confirming reversal timing.',
        troubleshootingSteps: [
          {
            stepNumber: 1,
            title: 'Check pending vs posted state',
            instruction:
              'Check your bank app to see if one or both $342.00 entries are marked "Pending" authorization holds.',
            expectedOutcome: 'Pending holds often release automatically in 3-5 business days if uncaptured.',
          },
          {
            stepNumber: 2,
            title: 'Share bank transaction references',
            instruction:
              'Reply with the transaction reference numbers or last 4 digits of the Visa card so Billing can trace both charges.',
            expectedOutcome: 'Enables Billing & Payments to verify settlement status on #NS-84920.',
          },
        ],
        solutionClassification: 'Employee-Assisted Solution',
        policyClarificationNeeded: false,
        citedKnowledgeIds: ['kb-payment-duplicate'],
        citedKnowledgeTitles: ['Duplicate Charge & Checkout Timeout Verification Guide'],
        verificationPrompt: 'Did this solution resolve your problem?',
        verificationStatus: 'Pending',
        resolutionType: null,
        feedbackHistory: [],
        handoffReport: null,
      },
      reopenedCount: 0,
      isDemo: true,
      originalContactAt: minsAgo(25),
      lastCustomerResponseAt: minsAgo(22),
      slaStartAt: minsAgo(22),
      firstRespondedAt: null,
      createdAt: minsAgo(22),
      updatedAt: minsAgo(18),
      resolvedAt: null,
    },
    {
      title: 'Express delivery delayed 5 days beyond promised date',
      description:
        'Order #NS-84711 was supposed to arrive by November 23 for an office setup deadline. Tracking has been stuck at "Departed regional hub" since November 21 with zero courier updates. I paid extra for 2-day express shipping.',
      customer: {
        name: 'Marcus Chen',
        email: 'm.chen@example.com',
        orderId: 'NS-84711',
        attachmentRef: '',
      },
      channel: 'Email',
      category: 'Delivery',
      aiUrgency: 'High',
      finalUrgency: 'High',
      priorityReason: 'Priority review queue — Express shipment stalled in transit past promised date.',
      priorityHistory: [
        {
          id: 'pch-demo-2a',
          fromUrgency: null,
          toUrgency: 'High',
          source: 'AI',
          reason: 'Sample pre-seeded triage classification',
          actor: 'Demo Seed',
          timestamp: minsAgo(48),
        },
      ],
      sentiment: 'Negative',
      summary:
        'Paid express shipment #NS-84711 has had no carrier scan since Nov 21 and missed its Nov 23 delivery commitment.',
      keyIssues: [
        'Delivery delayed 5 days past promised window',
        'Carrier tracking stalled since Nov 21',
        'Paid express shipping SLA missed',
      ],
      detectedEntities: ['NS-84711', 'Nov 23', 'Nov 21', '2-day express shipping'],
      possibleRootCause: 'Potential carrier hub misroute or lost scan during transit handoff.',
      missingInformation: ['Carrier tracking number', 'Confirm shipping zip code'],
      recommendedAction:
        'Open carrier trace with logistics partner for #NS-84711 and review shipping fee adjustment eligibility after carrier confirms status.',
      assignedDepartment: 'Logistics & Fulfillment',
      assignedAgent: 'Priya Nair',
      suggestedAgent: 'Priya Nair',
      status: 'In Progress',
      escalationRequired: false,
      escalationStatus: 'None',
      escalationReason: null,
      escalationSource: 'None',
      escalationHistory: [],
      customerReplyDraft:
        'Hi Marcus, I understand how disruptive a 5-day delay on an express order is, especially for an office deadline. Our Logistics team is opening an urgent carrier trace on order #NS-84711 to locate the shipment and will follow up once the carrier provides a confirmed scan update.',
      replyDraftStatus: 'Unreviewed',
      confidence: 0.88,
      duplicateSuggestions: [],
      diagnosis: {
        problemStatement:
          'Express shipment #NS-84711 stalled at "Departed regional hub" since Nov 21 and missed its Nov 23 commitment.',
        customerIntent: 'Locate delayed express shipment and obtain delivery update or fee review.',
        affectedFunctionality: 'Express parcel fulfillment & carrier tracking',
        confirmedFacts: [
          'Order #NS-84711 supplied.',
          'Customer paid for 2-day express shipping.',
          'Last tracking milestone recorded Nov 21 at regional hub.',
        ],
        possibleCauses: [
          'Carrier hub sortation misroute or missed transit scan.',
          'Parcel delayed in regional transit due to weather/capacity backlog.',
        ],
        rootCauseHypothesis: 'Potential carrier hub misroute or lost scan during transit handoff.',
        supportingEvidence: ['NS-84711', 'Departed regional hub', 'Nov 21', 'Nov 23'],
        missingInformation: ['Carrier tracking number', 'Confirm shipping zip code'],
        diagnosticQuestions: ['Can you confirm the destination postal/zip code for order #NS-84711?'],
        recommendedInvestigationSteps: [
          'Retrieve carrier tracking reference for #NS-84711 and initiate an express carrier trace.',
        ],
        confidenceEstimate: 0.88,
        confidenceLimitations: 'Carrier API telemetry has not been queried directly by AI.',
        contradictions: [],
      },
      resolutionPlan: {
        customerFriendlyExplanation:
          'Your express package appears stalled between carrier facilities after Nov 21. Logistics & Fulfillment must initiate a carrier trace before any replacement or express fee review can be finalized.',
        troubleshootingSteps: [
          {
            stepNumber: 1,
            title: 'Confirm destination address',
            instruction: 'Verify the delivery zip/postal code on order #NS-84711 so our trace matches carrier records.',
            expectedOutcome: 'Prevents misrouted address holds during carrier investigation.',
          },
          {
            stepNumber: 2,
            title: 'Carrier trace opened',
            instruction: 'Logistics & Fulfillment logs an urgent scan inquiry with the carrier for #NS-84711.',
            expectedOutcome: 'Updated delivery ETA or confirmed lost-in-transit status within carrier SLA.',
          },
        ],
        solutionClassification: 'Requires External Verification',
        policyClarificationNeeded: false,
        citedKnowledgeIds: ['kb-delivery-policy'],
        citedKnowledgeTitles: ['Express & Standard Delivery Delay and Carrier Trace Policy'],
        verificationPrompt: 'Did this solution resolve your problem?',
        verificationStatus: 'Pending',
        resolutionType: null,
        feedbackHistory: [],
        handoffReport: null,
      },
      reopenedCount: 0,
      isDemo: true,
      originalContactAt: minsAgo(55),
      lastCustomerResponseAt: minsAgo(48),
      slaStartAt: minsAgo(48),
      firstRespondedAt: minsAgo(35),
      createdAt: minsAgo(48),
      updatedAt: minsAgo(35),
      resolvedAt: null,
    },
    {
      title: 'Ceramic mug set arrived shattered inside intact outer box',
      description:
        'My order #NS-84805 arrived today. The outer cardboard carton looked fine, but inside there was almost no bubble wrap and 3 of the 4 ceramic mugs were completely shattered with sharp shards.',
      customer: {
        name: 'Hannah Alverez',
        email: 'hannah.alverez@example.com',
        orderId: 'NS-84805',
        attachmentRef: 'damaged_mugs_photo.jpg',
      },
      channel: 'Website',
      category: 'Product Quality',
      aiUrgency: 'High',
      finalUrgency: 'High',
      priorityReason: 'Priority review queue — Damaged goods with sharp-fragment packaging issue.',
      priorityHistory: [
        {
          id: 'pch-demo-3a',
          fromUrgency: null,
          toUrgency: 'High',
          source: 'AI',
          reason: 'Sample pre-seeded triage classification',
          actor: 'Demo Seed',
          timestamp: minsAgo(95),
        },
      ],
      sentiment: 'Negative',
      summary:
        'Three of four ceramic mugs in order #NS-84805 arrived shattered due to insufficient internal cushioning.',
      keyIssues: [
        '3 of 4 ceramic mugs arrived broken',
        'Insufficient internal protective packaging',
        'Sharp ceramic shards inside package',
      ],
      detectedEntities: ['NS-84805', 'ceramic mug set', '3 of 4 mugs'],
      possibleRootCause: 'Insufficient protective packaging material at fulfillment packing station.',
      missingInformation: ['Packing slip batch/station code if visible'],
      recommendedAction:
        'Review attached damage photo (damaged_mugs_photo.jpg), log packaging QA defect, and process replacement/refund approval.',
      assignedDepartment: 'Quality Assurance',
      assignedAgent: 'Elena Rostova',
      suggestedAgent: 'Elena Rostova',
      status: 'Open',
      escalationRequired: false,
      escalationStatus: 'None',
      escalationReason: null,
      escalationSource: 'None',
      escalationHistory: [],
      customerReplyDraft:
        'Hi Hannah, I am sorry your ceramic mug set in order #NS-84805 arrived damaged. Please keep the package safely aside while our Quality Assurance team reviews your uploaded photo and evaluates replacement or refund options under our damaged-goods claim policy.',
      replyDraftStatus: 'Unreviewed',
      confidence: 0.92,
      duplicateSuggestions: [],
      diagnosis: {
        problemStatement:
          '3 of 4 ceramic mugs in order #NS-84805 arrived broken with sharp shards despite intact outer carton.',
        customerIntent: 'Report transit damage and obtain replacement or refund claim review.',
        affectedFunctionality: 'Fulfillment protective packaging & item integrity',
        confirmedFacts: [
          'Order #NS-84805 and photo damaged_mugs_photo.jpg supplied.',
          'Outer box intact; internal cushioning minimal.',
          '3 of 4 ceramic mugs shattered.',
        ],
        possibleCauses: ['Insufficient bubble wrap at warehouse packing station.'],
        rootCauseHypothesis: 'Insufficient protective packaging material at fulfillment packing station.',
        supportingEvidence: ['NS-84805', 'damaged_mugs_photo.jpg', 'almost no bubble wrap'],
        missingInformation: ['Packing slip batch/station code if visible'],
        diagnosticQuestions: ['Do you prefer a replacement set or claim review for a refund once QA approves?'],
        recommendedInvestigationSteps: [
          'Inspect attached damaged_mugs_photo.jpg.',
          'Log packaging defect for fulfillment QA audit.',
        ],
        confidenceEstimate: 0.92,
        confidenceLimitations: 'Attachment image file is referenced by name; visual inspection by QA agent required.',
        contradictions: [],
      },
      resolutionPlan: {
        customerFriendlyExplanation:
          'Because ceramic shards pose a safety risk, please do not handle broken fragments bare-handed. Our Quality Assurance team will inspect your submitted photo and review claim approval.',
        troubleshootingSteps: [
          {
            stepNumber: 1,
            title: 'Set packaging aside safely',
            instruction: 'Keep the damaged box sealed safely aside until QA confirms claim review.',
            expectedOutcome: 'Prevents injury and preserves evidence if carrier inspection is needed.',
          },
          {
            stepNumber: 2,
            title: 'QA claim review',
            instruction: 'Quality Assurance verifies attached photo damaged_mugs_photo.jpg for replacement/refund eligibility.',
            expectedOutcome: 'Claim approval for replacement shipment or refund review.',
          },
        ],
        solutionClassification: 'Requires Company Approval',
        policyClarificationNeeded: false,
        citedKnowledgeIds: ['kb-damaged-goods'],
        citedKnowledgeTitles: ['Damaged Product Arrival & Packaging Claim Procedure'],
        verificationPrompt: 'Did this solution resolve your problem?',
        verificationStatus: 'Pending',
        resolutionType: null,
        feedbackHistory: [],
        handoffReport: null,
      },
      reopenedCount: 0,
      isDemo: true,
      originalContactAt: minsAgo(105),
      lastCustomerResponseAt: minsAgo(95),
      slaStartAt: minsAgo(95),
      firstRespondedAt: null,
      createdAt: minsAgo(95),
      updatedAt: minsAgo(90),
      resolvedAt: null,
    },
    {
      title: 'Repeated login failure and 2FA code loop on web portal',
      description:
        'Every time I try to sign in to my workspace account since yesterday evening, the 6-digit 2FA code says "Session expired, please try again" immediately after submission. I have tried Chrome and Safari and cleared cookies multiple times. I am completely locked out.',
      customer: {
        name: 'Tariq Mahmood',
        email: 'tariq.m@example.com',
        orderId: '',
        attachmentRef: '',
      },
      channel: 'Phone',
      category: 'Technical Issue',
      aiUrgency: 'High',
      finalUrgency: 'Critical',
      priorityReason:
        'Immediate review required — Active service interruption or account access blockage; Repeated customer follow-up detected.',
      priorityHistory: [
        {
          id: 'pch-demo-4a',
          fromUrgency: null,
          toUrgency: 'High',
          source: 'AI',
          reason: 'Sample pre-seeded triage classification',
          actor: 'Demo Seed',
          timestamp: minsAgo(140),
        },
        {
          id: 'pch-demo-4b',
          fromUrgency: 'High',
          toUrgency: 'Critical',
          source: 'Policy Engine',
          reason: 'Active lockout across multiple browsers with repeated failure',
          actor: 'ResolveAI Policy Engine',
          timestamp: minsAgo(140),
        },
      ],
      sentiment: 'Negative',
      summary:
        'Customer is locked out of their web portal account due to a repeating 2FA "Session expired" loop across Chrome and Safari.',
      keyIssues: [
        'Complete account login lockout',
        '2FA verification throws immediate session expired error',
        'Persists across browsers and cookie clears',
      ],
      detectedEntities: ['2FA code', 'Chrome', 'Safari'],
      possibleRootCause:
        'Possible auth session token TTL mismatch or device clock drift on 2FA verification endpoint.',
      missingInformation: ['Workspace ID', 'Device system clock sync status', 'Approximate UTC timestamp of failed attempts'],
      recommendedAction:
        'Inspect auth/2FA session logs for tariq.m@example.com and escalate to Technical Support if token validation error reproduces.',
      assignedDepartment: 'Technical Support',
      assignedAgent: 'Lucas Meyer',
      suggestedAgent: 'Lucas Meyer',
      status: 'In Progress',
      escalationRequired: true,
      escalationStatus: 'Acknowledged',
      escalationReason: 'Complete account lockout across multiple browsers.',
      escalationSource: 'Policy Engine',
      escalationHistory: [
        {
          id: 'esc-demo-4a',
          status: 'Escalated',
          reason: 'Complete account lockout across multiple browsers.',
          actor: 'ResolveAI Policy Engine',
          timestamp: minsAgo(140),
        },
        {
          id: 'esc-demo-4b',
          status: 'Acknowledged',
          reason: 'Acknowledged by Lucas Meyer; investigating auth logs.',
          actor: 'Lucas Meyer',
          timestamp: minsAgo(110),
        },
      ],
      customerReplyDraft:
        'Hi Tariq, thank you for detailing the steps you have already tried on Chrome and Safari. Could you check if automatic time sync is enabled on your device and test an incognito window while our Technical Support team checks authentication logs for your workspace?',
      replyDraftStatus: 'Unreviewed',
      confidence: 0.89,
      duplicateSuggestions: [],
      diagnosis: {
        problemStatement:
          'Account login fails at 2FA submission with "Session expired, please try again" on both Chrome and Safari.',
        customerIntent: 'Regain access to locked workspace portal account.',
        affectedFunctionality: 'Portal authentication & 2FA verification flow',
        confirmedFacts: [
          'Customer email tariq.m@example.com provided.',
          '6-digit 2FA throws immediate "Session expired" error.',
          'Already tested Chrome, Safari, and cleared cookies.',
        ],
        possibleCauses: [
          'Client device clock drift invalidating TOTP/session window.',
          'Server-side auth session token TTL mismatch.',
          'Browser privacy extension blocking session cookie persistence.',
        ],
        rootCauseHypothesis:
          'Possible auth session token TTL mismatch or device clock drift on 2FA verification endpoint.',
        supportingEvidence: ['Session expired', 'Chrome', 'Safari', 'cleared cookies'],
        missingInformation: ['Workspace ID', 'Device system clock sync status'],
        diagnosticQuestions: [
          'Is automatic date/time synchronization enabled on your device and authenticator phone?',
          'Does the error also occur in a private/incognito window with extensions disabled?',
        ],
        recommendedInvestigationSteps: [
          'Check 2FA token validation logs for tariq.m@example.com.',
          'Verify session cookie SameSite/TTL behavior on auth endpoint.',
        ],
        confidenceEstimate: 0.89,
        confidenceLimitations: 'Auth server logs have not been queried directly by AI.',
        contradictions: [],
      },
      resolutionPlan: {
        customerFriendlyExplanation:
          'An immediate "Session expired" loop after entering a 6-digit 2FA code usually points to device clock drift or a browser privacy extension interrupting the session token.',
        troubleshootingSteps: [
          {
            stepNumber: 1,
            title: 'Verify automatic time sync',
            instruction:
              'Enable "Set time automatically" on both your computer and authenticator device, then wait for a fresh 6-digit code.',
            expectedOutcome: 'Eliminates TOTP code window mismatches caused by clock drift.',
          },
          {
            stepNumber: 2,
            title: 'Test clean Incognito session',
            instruction:
              'Open an Incognito/Private window with browser extensions disabled and attempt login once.',
            expectedOutcome: 'Confirms whether an extension is blocking the auth session cookie.',
          },
        ],
        solutionClassification: 'Requires Technical Investigation',
        policyClarificationNeeded: false,
        citedKnowledgeIds: ['kb-account-2fa'],
        citedKnowledgeTitles: ['Web Portal Login Failure & 2FA Session Expired Loop Runbook'],
        verificationPrompt: 'Did this solution resolve your problem?',
        verificationStatus: 'Pending',
        resolutionType: null,
        feedbackHistory: [],
        handoffReport: null,
      },
      reopenedCount: 0,
      isDemo: true,
      originalContactAt: minsAgo(160),
      lastCustomerResponseAt: minsAgo(140),
      slaStartAt: minsAgo(140),
      firstRespondedAt: minsAgo(110),
      createdAt: minsAgo(140),
      updatedAt: minsAgo(105),
      resolvedAt: null,
    },
    {
      title: 'Approved refund not received after 10 business days',
      description:
        'I returned the wireless headset from order #NS-83109 and received a return-accepted email on November 12 stating my refund of $129.00 was initiated. It has been over 10 business days and nothing has posted to my Mastercard.',
      customer: {
        name: 'Sofia Lindqvist',
        email: 'sofia.l@example.com',
        orderId: 'NS-83109',
        attachmentRef: '',
      },
      channel: 'Email',
      category: 'Refund',
      aiUrgency: 'Medium',
      finalUrgency: 'Medium',
      priorityReason: 'Standard triage queue — Refund settlement status verification needed.',
      priorityHistory: [
        {
          id: 'pch-demo-5a',
          fromUrgency: null,
          toUrgency: 'Medium',
          source: 'AI',
          reason: 'Sample pre-seeded triage classification',
          actor: 'Demo Seed',
          timestamp: minsAgo(320),
        },
      ],
      sentiment: 'Negative',
      summary:
        'Customer reports an approved $129.00 refund for returned order #NS-83109 has not appeared on Mastercard after 10+ business days.',
      keyIssues: [
        'Refund of $129.00 not received after 10 business days',
        'Return confirmation email received Nov 12',
      ],
      detectedEntities: ['NS-83109', '$129.00', 'Mastercard', 'November 12'],
      possibleRootCause:
        'Possible refund batch settlement delay or gateway ARN tracking discrepancy.',
      missingInformation: ['Refund confirmation reference number'],
      recommendedAction:
        'Verify refund settlement state in payment processor for #NS-83109 and provide Acquirer Reference Number (ARN) once confirmed.',
      assignedDepartment: 'Refunds & Claims',
      assignedAgent: 'Devon Brooks',
      suggestedAgent: 'Devon Brooks',
      status: 'Resolved',
      escalationRequired: false,
      escalationStatus: 'None',
      escalationReason: null,
      escalationSource: 'None',
      escalationHistory: [],
      customerReplyDraft:
        'Hi Sofia, we confirmed the Acquirer Reference Number (ARN) for your $129.00 refund on order #NS-83109 and verified that settlement cleared to your issuing bank. Please share the ARN with your card issuer if it does not display within 24 hours.',
      replyDraftStatus: 'Reviewed',
      confidence: 0.87,
      duplicateSuggestions: [],
      diagnosis: {
        problemStatement:
          'Approved $129.00 refund for order #NS-83109 initiated Nov 12 has not posted to customer Mastercard after 10 business days.',
        customerIntent: 'Trace settled refund and obtain bank confirmation details.',
        affectedFunctionality: 'Refund batch settlement & ARN tracing',
        confirmedFacts: [
          'Order #NS-83109 and email supplied.',
          'Return acceptance received Nov 12 for $129.00.',
        ],
        possibleCauses: ['Issuing bank posting lag after settlement batch completion.'],
        rootCauseHypothesis: 'Possible refund batch settlement delay or gateway ARN tracking discrepancy.',
        supportingEvidence: ['NS-83109', '$129.00', 'Mastercard', 'November 12'],
        missingInformation: ['Refund confirmation reference number'],
        diagnosticQuestions: [],
        recommendedInvestigationSteps: ['Retrieve processor ARN for #NS-83109 settlement.'],
        confidenceEstimate: 0.87,
        confidenceLimitations: 'Verified by human support specialist upon resolution.',
        contradictions: [],
      },
      resolutionPlan: {
        customerFriendlyExplanation:
          'Card issuers sometimes take up to 10 business days to post a settled refund. Sharing the Acquirer Reference Number (ARN) lets your bank locate the transaction immediately.',
        troubleshootingSteps: [
          {
            stepNumber: 1,
            title: 'Verify ARN with card issuer',
            instruction: 'Contact Mastercard issuer support with the verified ARN provided by Refunds & Claims.',
            expectedOutcome: 'Issuing bank traces and posts the settled $129.00 credit.',
          },
        ],
        solutionClassification: 'Employee-Assisted Solution',
        policyClarificationNeeded: false,
        citedKnowledgeIds: ['kb-refund-policy'],
        citedKnowledgeTitles: ['Refund Settlement Timelines & ARN Tracking Policy'],
        verificationPrompt: 'Did this solution resolve your problem?',
        verificationStatus: 'Resolved',
        resolutionType: 'Human-Assisted',
        feedbackHistory: [
          {
            id: 'rfb-demo-5',
            outcome: 'Resolved',
            customerFeedback: 'Bank located the credit using the ARN.',
            aiResponseSummary: 'Marked resolved following ARN confirmation.',
            nextAction: 'Ticket closed.',
            escalationTriggered: false,
            actor: 'Sofia Lindqvist',
            timestamp: minsAgo(180),
          },
        ],
        handoffReport: null,
      },
      reopenedCount: 0,
      isDemo: true,
      originalContactAt: minsAgo(340),
      lastCustomerResponseAt: minsAgo(180),
      slaStartAt: minsAgo(320),
      firstRespondedAt: minsAgo(290),
      createdAt: minsAgo(320),
      updatedAt: minsAgo(180),
      resolvedAt: minsAgo(180),
    },
  ];

  const complaints: ComplaintRecord[] = [];
  const activities: ActivityEntry[] = [];
  const notes: InternalNote[] = [];

  for (const s of samples) {
    const id = allocateId();
    const record: ComplaintRecord = {
      ...s,
      id,
    };
    complaints.push(record);

    activities.push({
      id: `act-${id}-create`,
      ticketId: id,
      action: 'Demo Sample Seeded',
      previousValue: null,
      newValue: `${record.category} · ${record.finalUrgency} (${record.status})`,
      actor: 'Demo Seed Generator',
      timestamp: record.createdAt,
    });
  }

  if (complaints[0]) {
    notes.push({
      id: `note-${complaints[0].id}-1`,
      ticketId: complaints[0].id,
      content: 'Sample note: Flagged for gateway duplicate-authorization lookup with Stripe/Visa logs.',
      author: 'Maya Lin',
      timestamp: minsAgo(18),
    });
  }
  if (complaints[4]) {
    activities.push({
      id: `act-${complaints[4].id}-resolved`,
      ticketId: complaints[4].id,
      action: 'Status Changed',
      previousValue: 'In Progress',
      newValue: 'Resolved',
      actor: 'Devon Brooks',
      timestamp: complaints[4].resolvedAt ?? minsAgo(180),
    });
  }

  return { complaints, activities, notes };
}
