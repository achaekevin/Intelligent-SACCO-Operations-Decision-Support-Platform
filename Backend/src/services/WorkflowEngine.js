import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { getDbSchema, safeQuery, ensureGovernanceTables } from '../utils/schemaHelper.js';

export class WorkflowEngine {
  static workflows = [
    {
      id: 'wf_loan_standard',
      name: 'Standard Loan Approval Workflow',
      entityType: 'LOAN',
      steps: [
        { level: 1, role: 'LOAN_OFFICER', label: 'Loan Officer Verification' },
        { level: 2, role: 'BRANCH_MANAGER', label: 'Branch Manager Review' },
        { level: 3, role: 'CREDIT_COMMITTEE', label: 'Credit Committee Approval' },
        { level: 4, role: 'CEO', label: 'CEO Final Sanction' },
      ],
      minAmountForCeo: 2000000,
    },
    {
      id: 'wf_membership',
      name: 'Member Onboarding Approval',
      entityType: 'MEMBERSHIP',
      steps: [
        { level: 1, role: 'REGISTRATION_OFFICER', label: 'Document & KYC Verification' },
        { level: 2, role: 'BRANCH_MANAGER', label: 'Branch Manager Approval' },
      ],
    },
    {
      id: 'wf_withdrawal',
      name: 'Large Savings Withdrawal Approval',
      entityType: 'WITHDRAWAL',
      steps: [
        { level: 1, role: 'ACCOUNTANT', label: 'Accountant Verification' },
        { level: 2, role: 'MANAGER', label: 'Manager Authorization' },
      ],
    },
    {
      id: 'wf_expense',
      name: 'Operational Expense Approval',
      entityType: 'EXPENSE',
      steps: [
        { level: 1, role: 'ACCOUNTANT', label: 'Voucher Verification' },
        { level: 2, role: 'FINANCE_MANAGER', label: 'Budget Clearance' },
        { level: 3, role: 'CEO', label: 'CEO Expenditure Approval' },
      ],
    },
  ];

  static instances = [];

  static async getWorkflows() {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('workflows')) return this.workflows;

    await ensureGovernanceTables();
    const wfs = await safeQuery(`SELECT * FROM workflows ORDER BY created_at ASC`);
    const steps = await safeQuery(
      `SELECT ws.*, r.name AS role_name, r.code AS role_code
       FROM workflow_steps ws
       LEFT JOIN roles r ON r.id = ws.approver_role_id
       ORDER BY ws.step_order ASC`
    );

    if (wfs.length === 0) return this.workflows;

    return wfs.map((w) => {
      const wfSteps = steps
        .filter((s) => s.workflow_id === w.id)
        .map((s) => ({ level: s.step_order, role: s.role_code || s.role_name || 'MANAGER', label: s.step_name }));
      return {
        id: w.id,
        name: w.name,
        code: w.code,
        entityType: w.module || 'LOAN',
        isActive: Boolean(w.is_active),
        steps: wfSteps.length > 0 ? wfSteps : [{ level: 1, role: 'MANAGER', label: 'Manager Review' }],
      };
    });
  }

  static async createWorkflow(newWf) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('workflows')) {
      const wf = { id: `wf_${Date.now()}`, ...newWf, createdAt: new Date().toISOString() };
      this.workflows.push(wf);
      return wf;
    }

    await ensureGovernanceTables();
    const id = crypto.randomUUID();
    const code = (newWf.code || `WF_${String(newWf.entityType || 'GEN').toUpperCase()}_${Date.now().toString().slice(-4)}`).slice(0, 50);
    await sequelize.query(
      `INSERT INTO workflows (id, name, code, module, is_active, created_at) VALUES (?, ?, ?, ?, 1, NOW())`,
      { replacements: [id, newWf.name, code, String(newWf.entityType || 'LOANS').toUpperCase()] }
    );

    const stepList = Array.isArray(newWf.steps) ? newWf.steps : [];
    for (let i = 0; i < stepList.length; i++) {
      const st = stepList[i];
      await sequelize.query(
        `INSERT INTO workflow_steps (id, workflow_id, step_order, step_name, approver_role_id, created_at)
         VALUES (UUID(), ?, ?, ?, NULL, NOW())`,
        { replacements: [id, st.level || i + 1, `${st.label || st.role || 'Approval Step'}`] }
      );
    }

    return { id, code, name: newWf.name, entityType: newWf.entityType, steps: stepList, createdAt: new Date().toISOString() };
  }

  static updateWorkflow(id, updated) {
    const index = this.workflows.findIndex((w) => w.id === id);
    if (index !== -1) {
      this.workflows[index] = { ...this.workflows[index], ...updated };
      return this.workflows[index];
    }
    return null;
  }

  static initiateInstance({ entityType, entityId, amount, requestedBy }) {
    const workflow = this.workflows.find((w) => w.entityType === entityType) || this.workflows[0];
    
    // Filter steps based on conditions (e.g. CEO only if amount > threshold)
    let activeSteps = [...workflow.steps];
    if (workflow.minAmountForCeo && amount < workflow.minAmountForCeo) {
      activeSteps = activeSteps.filter((s) => s.role !== 'CEO');
    }

    const instance = {
      instanceId: `inst_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      workflowId: workflow.id,
      workflowName: workflow.name,
      entityType,
      entityId,
      amount,
      requestedBy,
      currentStepIndex: 0,
      currentRole: activeSteps[0].role,
      currentStepLabel: activeSteps[0].label,
      status: 'IN_PROGRESS', // IN_PROGRESS, APPROVED, REJECTED
      history: [
        {
          step: 0,
          action: 'INITIATED',
          performedBy: requestedBy || 'System',
          timestamp: new Date().toISOString(),
          comments: 'Workflow execution started',
        },
      ],
      steps: activeSteps,
    };

    this.instances.push(instance);
    return instance;
  }

  static advanceStep({ instanceId, userRole, userName, action, comments }) {
    const inst = this.instances.find((i) => i.instanceId === instanceId);
    if (!inst) throw new Error('Workflow instance not found');

    if (inst.status !== 'IN_PROGRESS') {
      throw new Error(`Workflow instance is already ${inst.status}`);
    }

    const currentStep = inst.steps[inst.currentStepIndex];

    inst.history.push({
      step: inst.currentStepIndex + 1,
      role: userRole,
      performedBy: userName,
      action, // APPROVE, REJECT, ESCALATE
      comments,
      timestamp: new Date().toISOString(),
    });

    if (action === 'REJECT') {
      inst.status = 'REJECTED';
      return inst;
    }

    if (inst.currentStepIndex + 1 < inst.steps.length) {
      inst.currentStepIndex += 1;
      inst.currentRole = inst.steps[inst.currentStepIndex].role;
      inst.currentStepLabel = inst.steps[inst.currentStepIndex].label;
    } else {
      inst.status = 'APPROVED';
    }

    return inst;
  }

  static async getPendingInstances(roleFilter = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase || !schema.tables.has('workflow_instances')) {
      let pending = this.instances.filter((i) => i.status === 'IN_PROGRESS');
      if (roleFilter) pending = pending.filter((i) => i.currentRole === roleFilter);
      return pending;
    }

    const rows = await safeQuery(
      `SELECT wi.*, w.name AS workflowName, w.module AS workflowModule
       FROM workflow_instances wi
       LEFT JOIN workflows w ON w.id = wi.workflow_id
       WHERE wi.status = 'IN_PROGRESS'
       ORDER BY wi.created_at DESC LIMIT 100`
    );
    return rows.map((r) => ({
      instanceId: r.id,
      workflowId: r.workflow_id,
      workflowName: r.workflowName || 'Approval Workflow',
      entityType: r.entity_type,
      entityId: r.entity_id,
      currentStepIndex: Math.max(0, Number(r.current_step_order || 1) - 1),
      status: r.status,
      createdAt: r.created_at,
    }));
  }
}

export default WorkflowEngine;
