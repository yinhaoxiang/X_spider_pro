/* eslint-disable react/prop-types */
import {
  DeleteOutlined,
  DownOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { App, Avatar, Button, Form, Input, Modal, Space, Tag } from 'antd';
import FormItem from 'antd/es/form/FormItem';
import { useForm } from 'antd/es/form/Form';
import React, { useEffect, useRef, useState } from 'react';
import { getAccountInfo } from '../twitter/api';
import { useAccountsStore } from '../stores/accounts';
import { XAccount } from '../interfaces/Account';
import {
  accountLabel,
  addAccountWithCookie,
  removeAccountById,
  switchAccount,
  SwitchStage,
} from '../utils/account-switch';
import { stringifyCookie } from '../utils/cookie';
import { AccountMatrix } from './AccountMatrix';
import { SwitchOverlay } from './SwitchOverlay';

const STAGE_ORDER: SwitchStage[] = ['drain', 'credential', 'mount', 'ready'];

export const Account: React.FC = () => {
  const accounts = useAccountsStore((state) => state.accounts);
  const activeId = useAccountsStore((state) => state.activeId);
  const active = accounts.find((a) => a.id === activeId) ?? null;
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [stage, setStage] = useState<SwitchStage | null>(null);
  const [transition, setTransition] = useState<{
    from: XAccount | null;
    to: XAccount;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const realStageRef = useRef<SwitchStage>('drain');
  const switchingRef = useRef(false);
  const [form] = useForm();
  const { message } = App.useApp();

  useEffect(
    () => () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    },
    [],
  );

  // 迁移过来的账号没有昵称/头像时，后台异步补全，不阻塞启动
  useEffect(() => {
    if (!active || active.screenName || !active.cookieString) return;
    let cancelled = false;
    getAccountInfo(active.cookieString)
      .then((info) => {
        if (cancelled) return;
        const current = useAccountsStore
          .getState()
          .accounts.find((a) => a.id === active.id);
        if (
          current &&
          useAccountsStore.getState().activeId === active.id &&
          !current.screenName
        ) {
          useAccountsStore.getState().upsertAccount({
            ...current,
            screenName: info.screenName,
            avatar: info.avatar,
          });
        }
      })
      .catch(() => {
        // 离线时保留本地 ID，下次启动再尝试
      });
    return () => {
      cancelled = true;
    };
  }, [active?.id, active?.screenName, active?.cookieString]);

  const onFormFinished = async (values: any) => {
    const cookieString = stringifyCookie(values);
    setSubmitting(true);
    try {
      const account = await addAccountWithCookie(cookieString);
      setAddModalOpen(false);
      setManageModalOpen(false);
      form.resetFields();
      message.success(`已添加并切换至 ${accountLabel(account)}`);
    } catch (err: any) {
      log.error(err);
      // 切换被占用等非网络错误要透出真实原因，避免误导为 Cookie 问题
      message.error(
        err?.message || '无法登录，请检查 Cookie 或代理配置是否正确',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const runSwitch = async (to: XAccount): Promise<boolean> => {
    if (switchingRef.current) return false;
    switchingRef.current = true;
    setSwitching(true);
    setFeedback(null);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = null;
    setMatrixOpen(false);
    setManageModalOpen(false);
    setTransition({ from: active, to });
    setStage('drain');
    realStageRef.current = 'drain';

    // 逐行推进过场显示，且不超过真实切换进度
    let displayIdx = 0;
    const timeline = setInterval(() => {
      const realIdx = STAGE_ORDER.indexOf(realStageRef.current);
      if (displayIdx < realIdx) {
        displayIdx += 1;
        setStage(STAGE_ORDER[displayIdx]);
      }
    }, 420);

    try {
      // 真实切换与过场最短展示时长并行，避免数据已切换但动画突然消失
      await Promise.all([
        switchAccount(to.id, (s) => {
          realStageRef.current = s;
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 1800)),
      ]);
      clearInterval(timeline);
      setStage('ready');
      await new Promise<void>((resolve) => setTimeout(resolve, 260));
      setFeedback(`✓ SESSION ESTABLISHED · ${accountLabel(to)}`);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setFeedback(null), 2200);
      return true;
    } catch (err: any) {
      message.error(err?.message ?? '切换账号失败');
      return false;
    } finally {
      clearInterval(timeline);
      setTransition(null);
      setStage(null);
      switchingRef.current = false;
      setSwitching(false);
    }
  };

  const onSwitch = async (id: string): Promise<boolean> => {
    if (id === activeId) return true;
    const target = accounts.find((a) => a.id === id);
    if (!target) {
      message.error('账号不存在');
      return false;
    }
    return runSwitch(target);
  };

  const onRemove = (account: XAccount) => {
    Modal.confirm({
      title: `删除账号 ${accountLabel(account)}？`,
      content: '将同时删除该账号的收藏夹与关注列表缓存，且不可恢复。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await removeAccountById(account.id);
          message.success('已删除账号及其本地数据');
        } catch (err: any) {
          message.error(err?.message ?? '删除账号失败');
        }
      },
    });
  };

  return (
    <>
      <div className="px-4">
        <section
          aria-label="个人信息"
          className="flex flex-col justify-center items-center border-b-[1px] py-6 border-sp-border"
        >
          <span className="sr-only" role="alert">
            {active
              ? `账号 ${active.screenName || active.id} 已登录，共 ${accounts.length} 个账号`
              : '账号未登录'}
          </span>
          <button
            type="button"
            className="flex flex-col items-center bg-transparent hover:opacity-90 transition-opacity"
            aria-label="切换或添加账号"
            onClick={() => {
              if (switching) return;
              if (active) setMatrixOpen(true);
              else setAddModalOpen(true);
            }}
          >
            {active ? (
              <>
                <Avatar size={50} src={active.avatar} alt="头像">
                  {active.screenName ? active.screenName[0].toUpperCase() : '@'}
                </Avatar>
                <div className="text-sp-text mt-1 font-bold flex items-center gap-1">
                  <span className="max-w-[110px] truncate">
                    {accountLabel(active)}
                  </span>
                  <DownOutlined className="text-[10px] text-sp-primary" />
                </div>
                <div className="text-xs text-sp-muted">
                  {accounts.length} 个账号 · 点击切换
                </div>
              </>
            ) : (
              <>
                <Avatar
                  size={50}
                  className="bg-sp-primary-soft text-sp-primary"
                >
                  <UserAddOutlined />
                </Avatar>
                <div className="text-sp-text mt-1 font-bold">添加账号</div>
              </>
            )}
          </button>
        </section>
      </div>

      <Modal
        title={active ? '添加 X 账号' : '设置 Twitter 的 Cookie'}
        open={addModalOpen}
        onOk={() => form.submit()}
        confirmLoading={submitting}
        okText="添加并切换"
        cancelText="取消"
        onCancel={() => setAddModalOpen(false)}
        destroyOnClose
      >
        <Form
          labelCol={{ span: 5 }}
          form={form}
          className="mt-4"
          onFinish={onFormFinished}
        >
          <FormItem
            name="auth_token"
            label="auth_token"
            rules={[{ type: 'string', required: true }]}
          >
            <Input placeholder="名称为 auth_token 的值" />
          </FormItem>
          <FormItem
            name="ct0"
            label="ct0"
            rules={[{ type: 'string', required: true }]}
          >
            <Input placeholder="名称为 ct0 的值" />
          </FormItem>
        </Form>
        <p className="mt-2">
          <button
            onClick={() => {
              Modal.confirm({
                title: '寻找 CookieString 的方法',
                icon: null,
                content: (
                  <>
                    <p>1. 打开推特并登录。</p>
                    <p>2. 按【F12】打开开发者工具。</p>
                    <p>3. 找到【应用程序（Applications）】选项卡。</p>
                    <p>
                      4. 在左侧列表中找到【Cookie】，展开并选中
                      【https://twitter.com】。
                    </p>
                    <p>
                      5.
                      在右侧找到名称为【auth_token】和【ct0】的项目，复制相应值填写表单即可。
                    </p>
                  </>
                ),
              });
            }}
            className="text-ant-color-link flex items-center bg-transparent"
          >
            <QuestionCircleOutlined
              className="transform translate-y-[0.6px]"
              aria-hidden
            />
            <span className="ml-1">寻找 CookieString 的方法</span>
          </button>
        </p>
        {submitting && (
          <span className="sr-only" role="status">
            登录中，请稍候
          </span>
        )}
      </Modal>

      <Modal
        title="管理 X 账号"
        open={manageModalOpen}
        footer={null}
        onCancel={() => setManageModalOpen(false)}
        destroyOnClose
      >
        <p className="text-sm text-ant-color-text-secondary mb-3">
          每个账号拥有独立的收藏夹与关注列表，切换时自动加载。
        </p>
        <Space direction="vertical" className="w-full" size={8}>
          {accounts.map((account) => (
            <div
              key={account.id}
              className="flex items-center gap-3 p-2 rounded-md border border-sp-border"
            >
              <Avatar size={32} src={account.avatar} alt="头像">
                {account.screenName ? account.screenName[0].toUpperCase() : '@'}
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold truncate">
                    {accountLabel(account)}
                  </span>
                  {account.id === activeId && (
                    <Tag color="cyan" className="!m-0 !text-[10px]">
                      当前
                    </Tag>
                  )}
                </div>
                <div className="text-xs text-sp-muted truncate">
                  ID: {account.id}
                </div>
              </div>
              {account.id !== activeId && (
                <Button
                  size="small"
                  onClick={async () => {
                    if (await onSwitch(account.id)) setManageModalOpen(false);
                  }}
                >
                  切换
                </Button>
              )}
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={() => onRemove(account)}
              />
            </div>
          ))}
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            block
            onClick={() => {
              setManageModalOpen(false);
              setAddModalOpen(true);
            }}
          >
            添加账号
          </Button>
        </Space>
      </Modal>

      <AccountMatrix
        open={matrixOpen && !switching}
        accounts={accounts}
        activeId={activeId}
        onSelect={(id) => {
          void onSwitch(id);
        }}
        onClose={() => setMatrixOpen(false)}
        onAdd={() => {
          setMatrixOpen(false);
          setAddModalOpen(true);
        }}
        onManage={() => {
          setMatrixOpen(false);
          setManageModalOpen(true);
        }}
      />
      {transition && (
        <SwitchOverlay
          from={transition.from}
          to={transition.to}
          stage={stage}
        />
      )}
      {feedback && (
        <>
          <div className="sw-flash" />
          <div className="sw-toast">{feedback}</div>
        </>
      )}
    </>
  );
};
