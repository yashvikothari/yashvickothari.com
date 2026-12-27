import React, { useEffect, useState } from 'react';

type TabKey = 'logs' | 'iam' | 'infra' | 'timeline';
type Quality = 'good' | 'warn' | 'bad';
type SubView = 'hub' | 'workspace' | 'debrief';

interface LogEntry {
  time: string;
  event: string;
  detail: string;
}

interface Option {
  text: string;
  quality: Quality;
  scoreDelta: number;
  riskDelta: number;
  feedbackTitle: string;
  feedbackText: string;
}

interface Stage {
  eyebrow: string;
  question: string;
  options: Option[];
}

interface PlaybookStep {
  step: string;
  title: string;
  desc: string;
}

interface Incident {
  id: string;
  title: string;
  subtitle: string;
  tags: string[];
  accountMeta: string;
  bannerDesc: string;
  initialRisk: number;
  evidence: {
    logs: LogEntry[];
    iam: string;
    infra: string;
    timeline: string;
  };
  stages: Stage[];
  playbook: PlaybookStep[];
  prevention: string;
}

interface DecisionRecord {
  stageTitle: string;
  choice: string;
  quality: Quality;
}

const INCIDENTS: Incident[] = [
  {
    id: 'INC-4172',
    title: 'IAM Privilege Escalation',
    subtitle: "A CI bot's stolen credentials become an admin session.",
    tags: ['IAM', 'CloudTrail', 'GuardDuty', 'S3'],
    accountMeta:
      'Suspicious IAM Credentials & Privilege Escalation | prod-payments-01 | 111122223333 | ap-south-1 (Mumbai) | synthetic data',
    bannerDesc:
      'GuardDuty flagged anomalous API activity from an unfamiliar IP against an IAM user (deploy-bot) that normally only runs CI deployments. CloudTrail shows credential creation for ops-admin that no one on the team recognises.',
    initialRisk: 92,
    evidence: {
      logs: [
        { time: '02:14:07', event: 'ConsoleLogin', detail: 'userIdentity: deploy-bot | sourceIP: 203.0.113.77 | MFA: false' },
        { time: '02:14:09', event: 'GetCallerIdentity', detail: 'userIdentity: deploy-bot | sourceIP: 203.0.113.77' },
        { time: '02:16:32', event: 'ListUsers', detail: 'userIdentity: deploy-bot | enumerated all 41 IAM users' },
        { time: '02:18:51', event: 'CreateAccessKey', detail: 'userIdentity: deploy-bot | created key for user: ops-admin' },
        { time: '02:21:09', event: 'GetCallerIdentity', detail: 'userIdentity: ops-admin (new AKIA...FG7Q) | sourceIP: 203.0.113.77' },
        { time: '02:24:44', event: 'AttachUserPolicy', detail: 'policy: AdministratorAccess attached to ops-admin' }
      ],
      iam: `// Attached policy on user: deploy-bot
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "ecs:UpdateService",
        "iam:ListUsers",
        "iam:CreateAccessKey"
      ],
      "Resource": "*"
    }
  ]
}
// RISK: iam:CreateAccessKey on "*" allows minting keys for ANY user including ops-admin.`,
      infra: `Account: prod-payments-01 (111122223333)
Region:  ap-south-1 (Mumbai)
Target:  IAM User "deploy-bot" (CI/CD pipeline runner)
Pivot:   IAM User "ops-admin" (Now has AdministratorAccess)
Assets:  s3://customer-data-backups, RDS payments-db, EKS cluster`,
      timeline: `02:14 UTC - GuardDuty: UnauthorizedAccess:IAMUser/ConsoleLoginSuccess.B
02:16 UTC - Reconnaissance: deploy-bot lists all 41 IAM users
02:18 UTC - Escalation: deploy-bot mints new access key for ops-admin
02:24 UTC - Persistence: AdministratorAccess attached to ops-admin
02:31 UTC - SOC alert acknowledged; investigation begins`
    },
    stages: [
      {
        eyebrow: 'STAGE 1 OF 4 - DETECT & VALIDATE',
        question: "GuardDuty raised a CRITICAL finding at 02:14 UTC. It's 02:31. What do you do first?",
        options: [
          {
            text: 'Pull the full CloudTrail trail for deploy-bot from the alert window',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -8,
            feedbackTitle: 'Evidence confirmed: this is real',
            feedbackText:
              'CloudTrail confirms the pattern: foreign console login without MFA from 203.0.113.77, IAM enumeration, and a new access key minted for ops-admin.'
          },
          {
            text: 'Check the GuardDuty finding details and threat-intel context only',
            quality: 'warn',
            scoreDelta: 15,
            riskDelta: -4,
            feedbackTitle: 'Partial picture: raw logs still needed',
            feedbackText:
              'GuardDuty confirms the IP is suspicious, but without CloudTrail you miss that ops-admin already has a newly minted access key.'
          },
          {
            text: 'Dismiss it: deploy-bot runs at night all the time',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 6,
            feedbackTitle: 'False assumption: attacker gains time',
            feedbackText:
              'CI bots do not log into the AWS Console without MFA from foreign IPs. Dismissing this hands the attacker AdministratorAccess.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 2 OF 4 - INVESTIGATE & ASSESS BLAST RADIUS',
        question: 'Confirmed: a foreign session created an access key for ops-admin. What do you examine next?',
        options: [
          {
            text: "Inspect deploy-bot's IAM policy for escalation paths",
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -10,
            feedbackTitle: 'Found the escalation path',
            feedbackText:
              "deploy-bot's policy allows iam:CreateAccessKey on *. That over-permission is the root cause; the compromise just exploited it."
          },
          {
            text: "Audit ops-admin's API activity since the new key was created",
            quality: 'warn',
            scoreDelta: 18,
            riskDelta: -6,
            feedbackTitle: 'Good blast-radius check, root cause still open',
            feedbackText:
              'You spot AttachUserPolicy for AdministratorAccess, but you still need to inspect why deploy-bot could mint keys in the first place.'
          },
          {
            text: 'Check S3 data access on customer-data-backups only',
            quality: 'bad',
            scoreDelta: 8,
            riskDelta: 4,
            feedbackTitle: 'Too narrow: missing the IAM takeover',
            feedbackText:
              'Checking one bucket misses the broader AdministratorAccess takeover happening across the account.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 3 OF 4 - CONTAIN THE THREAT',
        question:
          "The attacker holds an active AdministratorAccess session from ops-admin's new key. Containment time. What's your move?",
        options: [
          {
            text: "Disable ops-admin's attacker-created key, deactivate deploy-bot's keys, and revoke active IAM sessions",
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -32,
            feedbackTitle: 'Attacker locked out cleanly',
            feedbackText:
              'The rogue key is deleted, deploy-bot keys are deactivated, and an explicit inline deny revokes active sessions without breaking production infrastructure.'
          },
          {
            text: 'Delete the deploy-bot user outright, mid-deploy',
            quality: 'warn',
            scoreDelta: 12,
            riskDelta: -14,
            feedbackTitle: 'Heavy-handed: ops-admin session still live',
            feedbackText:
              'Deleting deploy-bot breaks CI pipelines and destroys forensic metadata while leaving the attacker active inside ops-admin.'
          },
          {
            text: 'Wait for the scheduled quarterly key rotation',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 8,
            feedbackTitle: 'Containment failed',
            feedbackText:
              'Leaving an active AdministratorAccess key in attacker hands guarantees full account compromise.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 4 OF 4 - ESCALATE, RECOVER & VERIFY',
        question: 'Access is cut. The account is stable. How do you close this out properly?',
        options: [
          {
            text: 'Escalate to security lead, rotate every credential deploy-bot touched, and rebuild CI with scoped OIDC roles',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -25,
            feedbackTitle: 'Full professional response',
            feedbackText:
              'Every secret in blast radius is rotated, CI moves to short-lived OIDC roles, and an SCP blocks iam:CreateAccessKey outside break-glass.'
          },
          {
            text: 'Rotate the keys and open a post-mortem ticket for next sprint',
            quality: 'warn',
            scoreDelta: 15,
            riskDelta: -10,
            feedbackTitle: 'Partial recovery: root cause lingers',
            feedbackText:
              'Static keys remain in CI and the wildcard IAM policy could be abused again before next sprint.'
          },
          {
            text: 'Rebuild the affected workloads and move on',
            quality: 'bad',
            scoreDelta: 5,
            riskDelta: 5,
            feedbackTitle: 'Unverified recovery',
            feedbackText:
              'Without rotating secrets and removing static credentials, the attacker may still hold persistent access.'
          }
        ]
      }
    ],
    playbook: [
      {
        step: '1 | DETECT',
        title: 'Follow the evidence, never the panic',
        desc: 'Start with GuardDuty, then pivot immediately to raw CloudTrail telemetry to build an exact API timeline.'
      },
      {
        step: '2 | CONTAIN',
        title: 'Cut the kill chain surgically',
        desc: 'Revoke attacker-minted keys, deactivate compromised identities, and attach an explicit deny to kill active sessions.'
      },
      {
        step: '3 | RECOVER',
        title: 'Rotate everything in blast radius',
        desc: 'Assume blast radius equals permission scope. Replace static CI keys with short-lived OIDC/SSO roles.'
      },
      {
        step: '4 | MONITOR',
        title: 'Watch for the encore',
        desc: 'Set CloudWatch alarms on CreateAccessKey and AttachUserPolicy from unknown IPs to catch re-entry attempts.'
      }
    ],
    prevention:
      'This entire chain existed because a CI user could mint credentials for anyone. Prevention is structural: SCPs that deny iam:CreateAccessKey outside break-glass, permissions boundaries on every role, and IAM Access Analyzer sweeps.'
  },
  {
    id: 'INC-5208',
    title: 'S3 Data Exfiltration',
    subtitle: '412 GB of customer backups are walking out the door.',
    tags: ['S3', 'CloudTrail', 'GuardDuty', 'IAM'],
    accountMeta:
      'Bulk S3 Data Exfiltration from Customer Backups | prod-analytics-02 | 444455556666 | us-east-1 (N. Virginia) | synthetic data',
    bannerDesc:
      'A cost-anomaly alarm fired: data transfer out of customer-data-backups jumped 400x overnight. CloudTrail shows an access key belonging to analytics-etl reading hundreds of PII objects at ~60 GB/hour.',
    initialRisk: 88,
    evidence: {
      logs: [
        { time: '02:03:11', event: 'GetCallerIdentity', detail: 'userIdentity: analytics-etl (AKIA...9XT2) | sourceIP: 198.51.100.23' },
        { time: '02:03:44', event: 'ListObjectsV2', detail: 's3://customer-data-backups | 12,408 objects listed' },
        { time: '02:05:02', event: 'GetObject', detail: 'pii/customers_2024.parquet | 2.9 GB | sourceIP: 198.51.100.23' },
        { time: '02:07:26', event: 'GetObject', detail: 'pii/transactions_q3.parquet | 1.4 GB | sourceIP: 198.51.100.23' },
        { time: '02:11:40', event: 'GetBucketPolicy', detail: 's3://customer-data-backups policy dumped by attacker' }
      ],
      iam: `// Attached policy on user: analytics-etl
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:ListBucket"],
      "Resource": "*"
    }
  ]
}
// RISK: Wildcard S3 read + never-rotated static key + no VPC endpoint condition.`,
      infra: `Account: prod-analytics-02 (444455556666)
Region:  us-east-1 (N. Virginia)
Bucket:  s3://customer-data-backups (Contains PII parquet exports)
Egress:  412 GB transferred in 23 minutes (~60 GB/hour)
Source:  Foreign IP 198.51.100.23 (Not corporate NAT or VPC)`,
      timeline: `02:03 UTC - analytics-etl key used from foreign IP 198.51.100.23
02:05 UTC - Rapid serial GetObject calls on pii/ prefix
02:15 UTC - Cost anomaly & egress spike alert triggered (400x baseline)
02:26 UTC - 412 GB exfiltrated; SOC response initiated`
    },
    stages: [
      {
        eyebrow: 'STAGE 1 OF 4 - DETECT & VALIDATE',
        question: "The cost alarm says 412 GB has left the bucket since 02:03 UTC. It's 02:26. First move?",
        options: [
          {
            text: 'Pull S3 server access logs and CloudTrail for customer-data-backups',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -8,
            feedbackTitle: 'Exfiltration confirmed and scoped',
            feedbackText:
              'Logs confirm foreign IP 198.51.100.23 running serial GetObject calls on the pii/ prefix at ~60 GB/hour.'
          },
          {
            text: 'Check data-transfer metrics and cost anomaly breakdown',
            quality: 'warn',
            scoreDelta: 14,
            riskDelta: -3,
            feedbackTitle: 'Confirms volume, not the actor',
            feedbackText:
              'Billing metrics confirm the spike, but you need S3 access logs and CloudTrail to identify the compromised key.'
          },
          {
            text: 'Assume the nightly ETL job is misbehaving and re-run it',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 8,
            feedbackTitle: 'Active breach ignored',
            feedbackText:
              'Every minute of delay means another gigabyte of customer PII leaves the account.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 2 OF 4 - INVESTIGATE & ASSESS BLAST RADIUS',
        question: 'Confirmed: active bulk reads from a foreign IP. What do you examine to scope the breach?',
        options: [
          {
            text: "Review analytics-etl's IAM policy and access-key history",
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -10,
            feedbackTitle: 'Root cause: wildcard read + never-rotated key',
            feedbackText:
              'analytics-etl holds s3:GetObject on * with an unrotated static key that works from any IP with no MFA.'
          },
          {
            text: 'Inspect the bucket policy and ACL on customer-data-backups',
            quality: 'warn',
            scoreDelta: 16,
            riskDelta: -5,
            feedbackTitle: 'Helpful, but IAM key is the real vector',
            feedbackText:
              'The bucket is private, meaning the attacker is authenticated via a valid IAM key with overly broad permissions.'
          },
          {
            text: 'Check EC2 CPU utilization in us-east-1',
            quality: 'bad',
            scoreDelta: 5,
            riskDelta: 4,
            feedbackTitle: 'Wrong telemetry',
            feedbackText:
              'The reads are coming from an external IP directly against the S3 API, not from your EC2 instances.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 3 OF 4 - CONTAIN THE THREAT',
        question: '412 GB is already gone and reads continue at ~60 GB/hour. Contain it. How?',
        options: [
          {
            text: 'Delete the compromised keys, attach an explicit S3 deny, and revoke active sessions',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -34,
            feedbackTitle: 'Egress stopped immediately',
            feedbackText:
              'Explicit S3 deny + key deletion halts all GetObject calls within seconds while preserving the bucket and logs.'
          },
          {
            text: 'Throttle the NAT gateway so the transfer slows down',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 8,
            feedbackTitle: 'You slowed the leak instead of stopping it',
            feedbackText:
              'Rate-limiting a breach is like putting a drip tray under a burst pipe, and external S3 calls bypass your NAT anyway.'
          },
          {
            text: 'Delete customer-data-backups to stop the bleeding',
            quality: 'bad',
            scoreDelta: 4,
            riskDelta: 6,
            feedbackTitle: 'Self-inflicted data loss',
            feedbackText:
              'Deleting production backups destroys business continuity and forensic evidence instead of revoking attacker access.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 4 OF 4 - ESCALATE, RECOVER & VERIFY',
        question: 'Reads have stopped. Customer PII left the account. Close this out the right way.',
        options: [
          {
            text: 'Escalate to security + privacy officer, scope exposed objects, rotate keys, and enforce VPC-endpoint-only bucket policy',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -24,
            feedbackTitle: 'Breach handled like a breach',
            feedbackText:
              'Legal/privacy teams get the exact object-level list of exposed PII, static keys are replaced with scoped roles, and S3 access is locked to your VPC endpoint.'
          },
          {
            text: 'Rotate the keys and write a quick note in the team channel',
            quality: 'warn',
            scoreDelta: 14,
            riskDelta: -8,
            feedbackTitle: 'Missing regulatory & privacy escalation',
            feedbackText:
              'PII exfiltration requires formal incident escalation and exact object-level scoping.'
          },
          {
            text: 'Re-create backups next week and move on',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 6,
            feedbackTitle: 'Unaddressed breach',
            feedbackText:
              'Ignoring PII exfiltration creates severe compliance and customer-trust exposure.'
          }
        ]
      }
    ],
    playbook: [
      {
        step: '1 | DETECT',
        title: 'Correlate billing anomalies with S3 logs',
        desc: 'Cost spikes are often the first signal of silent exfiltration. Immediately pull CloudTrail data events and S3 access logs.'
      },
      {
        step: '2 | CONTAIN',
        title: 'Stop egress without destroying evidence',
        desc: 'Deactivate compromised keys and apply an explicit deny policy; never delete the target bucket.'
      },
      {
        step: '3 | RECOVER',
        title: 'Scope exact PII exposure',
        desc: 'Compile the exact list of accessed object keys for legal/privacy reporting and migrate ETL jobs to IAM roles.'
      },
      {
        step: '4 | MONITOR',
        title: 'Enable GuardDuty S3 Protection',
        desc: 'Turn on GuardDuty S3 findings and per-bucket egress alarms to catch anomalous downloads in minutes.'
      }
    ],
    prevention:
      'Lock sensitive S3 buckets with aws:SourceVpce conditions so even a stolen credential cannot download data from outside your VPC, and eliminate long-lived static IAM keys.'
  },
  {
    id: 'INC-6391',
    title: 'Kubernetes Breakout',
    subtitle: "A rogue pod mints miners with your node's IAM role.",
    tags: ['EKS', 'IRSA', 'EC2', 'GuardDuty'],
    accountMeta:
      'Kubernetes Pod Breakout & Crypto-Mining Escalation | prod-payments-eks | 777788889999 | ap-south-1 (Mumbai) | synthetic data',
    bannerDesc:
      'GuardDuty flagged CryptoMiningBehavior:Kubernetes on the payments EKS cluster. A pod exploited a container-runtime flaw, read the node IAM role via IMDS, and launched 6x g5.4xlarge GPU instances for mining.',
    initialRisk: 90,
    evidence: {
      logs: [
        { time: '18:05:12', event: 'K8s Audit: CreateContainer', detail: 'ns: payments | image: unapproved/xmrig:latest | privileged: true' },
        { time: '18:06:40', event: 'AssumeRoleWithWebIdentity', detail: 'role: eks-node-role | token from compromised node 0abc7' },
        { time: '18:08:00', event: 'RunInstances', detail: '6x g5.4xlarge | sourceIP: node ENI 10.0.14.92 | KeyName: none' },
        { time: '18:11:35', event: 'CreateTags', detail: 'resources: i-09f8a... | tag: Name=worker-cache-temp' }
      ],
      iam: `// Attached policy on role: eks-node-role
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ec2:RunInstances", "ec2:CreateTags", "ecr:GetAuthorizationToken"],
      "Resource": "*"
    }
  ]
}
// RISK: Over-permissive node role + IMDSv1 enabled allows any escaped pod to launch GPU instances.`,
      infra: `Account: prod-payments-eks (777788889999)
Region:  ap-south-1 (Mumbai)
Cluster: eks-payments-prod (Node 10.0.14.92 compromised)
Rogue:   6x g5.4xlarge GPU EC2 instances actively mining`,
      timeline: `18:05 UTC - Unapproved privileged container deployed in payments namespace
18:06 UTC - Pod escapes to node & harvests eks-node-role credentials
18:08 UTC - 6x g5.4xlarge GPU instances launched via node role
18:26 UTC - GuardDuty CryptoMining alert fires; SOC responds`
    },
    stages: [
      {
        eyebrow: 'STAGE 1 OF 4 - DETECT & VALIDATE',
        question: "GuardDuty says cryptomining on the payments cluster. It's 18:26 UTC. What do you verify first?",
        options: [
          {
            text: 'Pull the EKS audit logs and the GuardDuty finding together',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -8,
            feedbackTitle: 'Breakout confirmed, entry point identified',
            feedbackText:
              'Audit logs show an unapproved image (xmrig) created at 18:05, followed 90 seconds later by eks-node-role launching GPU instances.'
          },
          {
            text: 'List EC2 instances and check the billing alarm breakdown',
            quality: 'warn',
            scoreDelta: 14,
            riskDelta: -4,
            feedbackTitle: 'Spots the miners, misses the K8s entry point',
            feedbackText:
              'You see the 6 GPU instances, but without EKS audit logs you do not know which pod and node launched them.'
          },
          {
            text: 'Reboot the busy node and hope the pod goes away',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 6,
            feedbackTitle: 'Miners keep running, evidence wiped',
            feedbackText:
              'Rebooting the node does not terminate the 6 rogue EC2 instances and destroys volatile forensic state.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 2 OF 4 - INVESTIGATE & ASSESS BLAST RADIUS',
        question: 'A pod escaped to the node identity. What do you scope before touching anything?',
        options: [
          {
            text: "Review eks-node-role's trust policy and IAM permissions",
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -10,
            feedbackTitle: 'Found the over-permissive node role',
            feedbackText:
              'eks-node-role has ec2:RunInstances on * and IMDSv1 is open, letting any pod on the node mint AWS resources.'
          },
          {
            text: 'Check whether other service-account tokens were stolen',
            quality: 'warn',
            scoreDelta: 15,
            riskDelta: -4,
            feedbackTitle: 'Scoped IRSA roles held, node role is the gap',
            feedbackText:
              'IRSA roles were properly scoped, so the real blast radius is the overly broad eks-node-role.'
          },
          {
            text: 'Restart the Kubernetes scheduler',
            quality: 'bad',
            scoreDelta: 4,
            riskDelta: 5,
            feedbackTitle: 'Unrelated action',
            feedbackText:
              'The scheduler is healthy; the issue is a privileged container breakout and an over-permissive node IAM role.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 3 OF 4 - CONTAIN THE THREAT',
        question: 'Six miners are burning money and the malicious pod is live. Containment plan?',
        options: [
          {
            text: 'Cordon & isolate the node, revoke eks-node-role sessions, terminate rogue EC2, quarantine image digest',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -34,
            feedbackTitle: 'Full surgical containment',
            feedbackText:
              'The compromised node is isolated, active node-role sessions are revoked, the 6 GPU miners are terminated, and the malicious image is blocked.'
          },
          {
            text: 'Delete the rogue pods and let the cluster heal',
            quality: 'bad',
            scoreDelta: 8,
            riskDelta: -4,
            feedbackTitle: 'Symptoms deleted, causes alive',
            feedbackText:
              'Deleting pods leaves the 6 EC2 miners running and allows the attacker to redeploy immediately.'
          },
          {
            text: 'Terminate the compromised node immediately, mid-shift',
            quality: 'warn',
            scoreDelta: 14,
            riskDelta: -12,
            feedbackTitle: 'Disruptive and incomplete',
            feedbackText:
              'Terminating the node disrupts legitimate payment pods while leaving the 6 rogue GPU instances active.'
          }
        ]
      },
      {
        eyebrow: 'STAGE 4 OF 4 - ESCALATE, RECOVER & VERIFY',
        question: 'Miners are down and the node is isolated. How do you make sure this never pays out again?',
        options: [
          {
            text: 'Patch runtime, enforce IMDSv2 (hop limit 1), bound node role with permissions boundary, and gate registries with admission policy',
            quality: 'good',
            scoreDelta: 25,
            riskDelta: -24,
            feedbackTitle: 'Hardened end-to-end',
            feedbackText:
              'IMDSv2 hop limit 1 blocks pods from reaching node metadata, admission policies block unapproved/privileged images, and least-privilege removes ec2:RunInstances.'
          },
          {
            text: 'Rotate node group tokens and schedule the patch for next maintenance window',
            quality: 'warn',
            scoreDelta: 14,
            riskDelta: -8,
            feedbackTitle: 'Better, but the door reopens on patch day',
            feedbackText:
              'Leaving ec2:RunInstances on the node role and unpatched runtime keeps the attack path open.'
          },
          {
            text: 'Rely on Kubernetes auto-healing and move on',
            quality: 'bad',
            scoreDelta: 0,
            riskDelta: 6,
            feedbackTitle: 'No root-cause fix',
            feedbackText: 'Auto-healing restores availability, not security.'
          }
        ]
      }
    ],
    playbook: [
      {
        step: '1 | DETECT',
        title: 'Correlate GuardDuty with K8s Audit Logs',
        desc: 'Tie cloud-layer alerts (RunInstances) back to the exact Kubernetes pod and namespace that triggered them.'
      },
      {
        step: '2 | CONTAIN',
        title: 'Isolate node + kill rogue cloud workloads',
        desc: 'Cordon the node, revoke active IAM role sessions, and terminate spawned EC2 miners together.'
      },
      {
        step: '3 | RECOVER',
        title: 'Enforce IMDSv2 & least-privilege node roles',
        desc: 'Set IMDSv2 hop limit to 1 so pods cannot reach node credentials, and strip ec2:RunInstances from worker nodes.'
      },
      {
        step: '4 | MONITOR',
        title: 'Gate images at admission',
        desc: 'Deploy OPA/Kyverno policies to block privileged containers and untrusted registries before they ever schedule.'
      }
    ],
    prevention:
      'Never give EKS worker nodes broad EC2 permissions. Enforce IMDSv2 with hop limit 1, use scoped IRSA for pod identities, and enforce admission control to block privileged or untrusted images.'
  }
];

function formatTimer(seconds: number): string {
  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return `T+${mins}:${secs}`;
}

export function IncidentChallenge() {
  const [subView, setSubView] = useState<SubView>('hub');
  const [activeIncident, setActiveIncident] = useState<Incident | null>(null);
  const [stageIdx, setStageIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [risk, setRisk] = useState(90);
  const [activeTab, setActiveTab] = useState<TabKey>('logs');
  const [selectedOptIdx, setSelectedOptIdx] = useState<number | null>(null);
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (subView !== 'workspace') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [subView]);

  const startIncident = (inc: Incident) => {
    setActiveIncident(inc);
    setStageIdx(0);
    setScore(0);
    setRisk(inc.initialRisk);
    setActiveTab('logs');
    setSelectedOptIdx(null);
    setDecisions([]);
    setElapsedSeconds(0);
    setSubView('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToHub = () => {
    setSubView('hub');
    setSelectedOptIdx(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectOption = (idx: number) => {
    if (!activeIncident || selectedOptIdx !== null) return;
    const stage = activeIncident.stages[stageIdx];
    const opt = stage.options[idx];

    setSelectedOptIdx(idx);
    setScore((prev) => Math.max(0, Math.min(100, prev + opt.scoreDelta)));
    setRisk((prev) => Math.max(0, Math.min(100, prev + opt.riskDelta)));
    setDecisions((prev) => [
      ...prev,
      {
        stageTitle: stage.eyebrow,
        choice: opt.text,
        quality: opt.quality
      }
    ]);
  };

  const handleNextStage = () => {
    if (!activeIncident) return;
    const isLast = stageIdx === activeIncident.stages.length - 1;
    if (isLast) {
      setSubView('debrief');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setStageIdx((prev) => prev + 1);
      setSelectedOptIdx(null);
    }
  };

  const clampedRisk = Math.max(0, Math.min(100, risk));
  const gaugeOffset = 220 - 220 * (clampedRisk / 100);
  const riskStatus =
    clampedRisk >= 75
      ? { label: 'CRITICAL', color: '#f43f5e' }
      : clampedRisk >= 50
      ? { label: 'HIGH', color: '#f59e0b' }
      : clampedRisk >= 25
      ? { label: 'MODERATE', color: '#eab308' }
      : { label: 'LOW', color: '#10b981' };

  const debriefMeta =
    score >= 85
      ? {
          rank: 'Containment Complete',
          subtitle:
            'Textbook cloud incident response. You followed raw evidence, cut the kill chain cleanly, and closed the root cause.'
        }
      : score >= 55
      ? {
          rank: 'Containment in Progress',
          subtitle:
            'You slowed or stopped the attacker, but left a few doors open. Study the recovery and prevention phases below.'
        }
      : {
          rank: 'Breach Escalated',
          subtitle:
            'The attacker maintained persistence or caused avoidable damage. Review the defender playbook below and try the surgical path.'
        };

  return (
    <div className="w-full text-slate-100">
      {/* SUB-VIEW A: INCIDENT SELECTION HUB */}
      {subView === 'hub' && (
        <div>
          <div className="mb-8">
            <a
              href="/"
              className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#151f2e] px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-teal-400/40 hover:bg-[#1a2638]"
            >
              ← Back to Portfolio
            </a>
            <span className="block font-mono text-xs font-semibold uppercase tracking-widest text-teal-400">
              The Yashvi Challenge
            </span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-50 sm:text-4xl">
              Your Cloud Is Under Attack. <span className="text-teal-400">Can You Secure It?</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
              Pick an attack. You will step into a synthetic AWS Security Operations Center with realistic evidence:
              CloudTrail logs, IAM policies, infrastructure state, and four decision stages to shut the attacker down.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {INCIDENTS.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-col justify-between gap-5 rounded-2xl border border-white/10 bg-[#111924] p-6 shadow-xl transition hover:border-white/20"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-400">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    </div>
                    <span className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-rose-400">
                      CRITICAL
                    </span>
                  </div>

                  <div className="mt-4 font-mono text-xs text-slate-500">{inc.id}</div>
                  <h2 className="mt-1 text-xl font-bold text-slate-100">{inc.title}</h2>
                  <p className="mt-1.5 text-sm text-slate-400">{inc.subtitle}</p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {inc.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => startIncident(inc)}
                  className="w-full cursor-pointer rounded-full bg-gradient-to-r from-teal-400 to-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-teal-500/20 transition hover:brightness-110"
                >
                  Start incident →
                </button>
              </div>
            ))}
          </div>

          <p className="mt-8 font-mono text-xs text-slate-500">
            Simulator uses 100% synthetic data: no real AWS accounts, keys, or credentials.
          </p>
        </div>
      )}

      {/* SUB-VIEW B: ACTIVE INCIDENT WORKSPACE */}
      {subView === 'workspace' && activeIncident && (
        <div>
          {/* Top Bar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#111924] px-4 py-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={backToHub}
                className="cursor-pointer rounded-full border border-white/15 bg-[#151f2e] px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-teal-400/40"
              >
                ← Incidents
              </button>
              <span className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-rose-400">
                {activeIncident.id}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-1 font-mono text-xs font-semibold text-amber-400">
                {formatTimer(elapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={() => startIncident(activeIncident)}
                className="cursor-pointer rounded-full border border-white/15 bg-[#151f2e] px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-teal-400/40"
              >
                Restart
              </button>
            </div>
          </div>

          {/* Alert Banner */}
          <div className="mb-6 rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-500/10 to-[#111924] p-5 sm:p-6">
            <div className="flex items-center gap-2.5 text-lg font-extrabold text-slate-50 sm:text-xl">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#f43f5e"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0"
              >
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>Your Cloud Is Under Attack. Can You Secure It?</span>
            </div>
            <div className="mt-2 font-mono text-xs text-rose-400">{activeIncident.accountMeta}</div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{activeIncident.bannerDesc}</p>
          </div>

          {/* Main Workspace Grid */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left Column: Evidence Viewer */}
            <div className="lg:col-span-7">
              <div className="mb-3 flex flex-wrap gap-2" role="tablist">
                {(
                  [
                    { key: 'logs', label: 'CloudTrail Logs' },
                    { key: 'iam', label: 'IAM Policies' },
                    { key: 'infra', label: 'Infrastructure' },
                    { key: 'timeline', label: 'Timeline' }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`cursor-pointer rounded-lg border px-3.5 py-2 font-mono text-xs transition ${
                      activeTab === tab.key
                        ? 'border-teal-400/40 bg-teal-400/15 font-semibold text-teal-300'
                        : 'border-white/10 bg-[#111924] text-slate-400 hover:border-white/20 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="max-h-[440px] overflow-y-auto rounded-xl border border-white/10 bg-[#0a0f18] p-4 font-mono text-xs leading-relaxed text-slate-300">
                {activeTab === 'logs' ? (
                  <div className="space-y-2">
                    {activeIncident.evidence.logs.map((entry, i) => (
                      <div
                        key={i}
                        className="rounded-lg border-b border-white/5 bg-white/[0.02] px-3 py-2.5"
                      >
                        <span className="mr-2 text-slate-500">{entry.time}</span>
                        <span className="mr-2 font-semibold text-rose-400">{entry.event}</span>
                        <span className="break-words text-slate-300">{entry.detail}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs text-slate-300">
                    {activeIncident.evidence[activeTab]}
                  </pre>
                )}
              </div>
            </div>

            {/* Right Column: Telemetry & Decision Engine */}
            <div className="space-y-5 lg:col-span-5">
              {/* Live Telemetry Card */}
              <div className="rounded-2xl border border-white/10 bg-[#111924] p-5 shadow-xl">
                <div className="mb-4 flex flex-wrap items-center justify-around gap-5">
                  <div className="relative flex h-[100px] w-[170px] flex-col items-center justify-end">
                    <svg className="absolute left-0 top-0 h-[100px] w-[170px]" viewBox="0 0 170 100">
                      <path
                        d="M 15 88 A 70 70 0 0 1 155 88"
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="12"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 15 88 A 70 70 0 0 1 155 88"
                        fill="none"
                        stroke={riskStatus.color}
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray="220"
                        strokeDashoffset={gaugeOffset}
                        style={{ transition: 'stroke-dashoffset 0.5s ease, stroke 0.4s ease' }}
                      />
                    </svg>
                    <div className="font-mono text-2xl font-extrabold leading-none text-slate-50">
                      {clampedRisk}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500">RISK / 100</div>
                  </div>

                  <div className="flex min-w-[130px] flex-col gap-3">
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">RISK LEVEL</div>
                      <div
                        className="font-mono text-sm font-bold tracking-wider"
                        style={{ color: riskStatus.color }}
                      >
                        {riskStatus.label}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">INCIDENT SCORE</div>
                      <div className="font-mono text-2xl font-extrabold text-teal-400">
                        {score}
                        <span className="text-sm font-semibold text-slate-500">/100</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-between font-mono text-xs text-slate-400">
                  <span>Decision progress</span>
                  <span>{decisions.length}/4 stages</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-teal-400 to-emerald-500 transition-all duration-300"
                    style={{ width: `${(decisions.length / 4) * 100}%` }}
                  />
                </div>
              </div>

              {/* 4-Stage Decision Engine Card */}
              <div className="rounded-2xl border border-white/10 bg-[#111924] p-5 shadow-xl">
                <div className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-400">
                  {activeIncident.stages[stageIdx].eyebrow}
                </div>
                <h2 className="mt-2 text-lg font-bold leading-snug text-slate-50">
                  {activeIncident.stages[stageIdx].question}
                </h2>

                <div className="mt-4 space-y-3">
                  {activeIncident.stages[stageIdx].options.map((opt, idx) => {
                    const isSelected = selectedOptIdx === idx;
                    const isLocked = selectedOptIdx !== null;
                    let stateClasses =
                      'border-white/10 bg-[#151f2e] hover:border-teal-400/40 hover:bg-[#1a2638]';

                    if (isSelected) {
                      if (opt.quality === 'good') {
                        stateClasses = 'border-emerald-500 bg-emerald-500/15 opacity-100';
                      } else if (opt.quality === 'warn') {
                        stateClasses = 'border-amber-500 bg-amber-500/15 opacity-100';
                      } else {
                        stateClasses = 'border-rose-500 bg-rose-500/15 opacity-100';
                      }
                    } else if (isLocked) {
                      stateClasses = 'border-white/5 bg-[#151f2e] opacity-55';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleSelectOption(idx)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm leading-snug text-slate-100 transition ${
                          isLocked ? 'cursor-default' : 'cursor-pointer'
                        } ${stateClasses}`}
                      >
                        <span>{opt.text}</span>
                        <span className="shrink-0 text-slate-500">›</span>
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Box */}
                {selectedOptIdx !== null && (() => {
                  const chosen = activeIncident.stages[stageIdx].options[selectedOptIdx];
                  const isLast = stageIdx === activeIncident.stages.length - 1;
                  const riskSign = chosen.riskDelta > 0 ? `+${chosen.riskDelta}` : `${chosen.riskDelta}`;
                  const boxStyle =
                    chosen.quality === 'good'
                      ? 'border-emerald-500/35 bg-emerald-500/10'
                      : chosen.quality === 'warn'
                      ? 'border-amber-500/35 bg-amber-500/10'
                      : 'border-rose-500/35 bg-rose-500/10';

                  return (
                    <div className={`mt-5 rounded-xl border p-4 ${boxStyle}`}>
                      <div className="text-sm font-bold text-slate-100">{chosen.feedbackTitle}</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                        {chosen.feedbackText}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex gap-3 font-mono text-xs font-semibold">
                          <span
                            className={
                              chosen.scoreDelta >= 20
                                ? 'text-emerald-400'
                                : chosen.scoreDelta > 0
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }
                          >
                            Score +{chosen.scoreDelta}
                          </span>
                          <span className={chosen.riskDelta < 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            Risk {riskSign}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleNextStage}
                          className="cursor-pointer rounded-full bg-gradient-to-r from-teal-400 to-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                        >
                          {isLast ? 'See Debrief →' : 'Continue →'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW C: FINAL DEBRIEF SCREEN */}
      {subView === 'debrief' && activeIncident && (
        <div>
          <div className="mb-6 rounded-2xl border border-white/10 bg-[#111924] px-6 py-9 text-center shadow-xl">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-amber-500/35 bg-amber-500/15 text-amber-400">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                <path d="M4 22h16" />
                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
              </svg>
            </div>

            <div className="font-mono text-xs text-slate-500">
              FINAL INCIDENT SCORE ({formatTimer(elapsedSeconds)})
            </div>
            <div className="my-2 font-mono text-4xl font-extrabold text-teal-400 sm:text-5xl">
              {score}/100
            </div>
            <div className="text-xl font-bold text-slate-100">{debriefMeta.rank}</div>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-400">{debriefMeta.subtitle}</p>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => startIncident(activeIncident)}
                className="cursor-pointer rounded-full bg-gradient-to-r from-teal-400 to-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:brightness-110"
              >
                Play again
              </button>
              <button
                type="button"
                onClick={backToHub}
                className="cursor-pointer rounded-full border border-white/15 bg-[#151f2e] px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-teal-400/40"
              >
                Different attack
              </button>
              <a
                href="/"
                className="rounded-full px-4 py-2.5 text-sm font-semibold text-slate-400 transition hover:text-teal-400"
              >
                Back to portfolio
              </a>
            </div>
          </div>

          {/* Decisions Summary */}
          <div className="mb-6 rounded-2xl border border-white/10 bg-[#111924] p-6">
            <span className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-400">
              Your Decisions
            </span>
            <div className="mt-4 space-y-3">
              {decisions.map((d, idx) => {
                const badgeStyle =
                  d.quality === 'good'
                    ? 'border-teal-400/30 bg-teal-400/15 text-teal-300'
                    : d.quality === 'warn'
                    ? 'border-amber-500/35 bg-amber-500/15 text-amber-400'
                    : 'border-rose-500/35 bg-rose-500/15 text-rose-400';
                const label = d.quality === 'good' ? 'OPTIMAL' : d.quality === 'warn' ? 'PARTIAL' : 'RISKY';

                return (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-[#151f2e] p-3.5"
                  >
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">{d.stageTitle}</div>
                      <div className="mt-1 text-sm text-slate-200">{d.choice}</div>
                    </div>
                    <span className={`shrink-0 rounded-md border px-2.5 py-1 font-mono text-xs ${badgeStyle}`}>
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4-Part Defender Playbook */}
          <span className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-400">
            Defender Playbook
          </span>
          <h2 className="mb-4 mt-1 text-2xl font-bold text-slate-50">How Yashvi runs this incident</h2>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {activeIncident.playbook.map((p, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-white/10 border-l-4 border-l-teal-400 bg-[#111924] p-5"
              >
                <div className="font-mono text-xs font-bold text-teal-400">{p.step}</div>
                <h3 className="mt-1 text-base font-bold text-slate-100">{p.title}</h3>
                <p className="mt-1.5 text-sm text-slate-400">{p.desc}</p>
              </div>
            ))}
          </div>

          {/* Prevention Card */}
          <div className="rounded-2xl border border-teal-400/30 bg-gradient-to-br from-teal-400/10 to-[#111924] p-6">
            <span className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-400">
              Long-Term Architecture
            </span>
            <h3 className="mt-1 text-lg font-bold text-slate-100">Make the next incident impossible</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{activeIncident.prevention}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default IncidentChallenge;
