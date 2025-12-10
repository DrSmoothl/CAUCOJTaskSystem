# HydroOJ 任务系统插件

一个功能完整的 HydroOJ 任务系统插件，用于管理和追踪用户完成特定任务的进度，特别适用于比赛参赛资格条件管理（如 ICPC、CCPC、天梯赛等）。

## 功能特点

### 🎯 任务管理
- 管理员创建、编辑、删除任务
- 支持任务启用/禁用
- 设置任务有效期（开始/结束日期）
- 限制最大认领人数

### 📋 任务点预设
内置多种任务点类型：

| 预设 | 说明 | 参数 |
|------|------|------|
| AC题目数量 | 用户AC的题目数量达到指定值 | 数量、日期范围 |
| 提交次数 | 用户提交代码的次数达到指定值 | 数量、日期范围 |
| 参加比赛次数 | 用户参加比赛的次数达到指定值 | 数量、日期范围 |
| 参加指定比赛 | 用户参加了指定的比赛 | 比赛ID |
| 比赛排名 | 用户在指定比赛中获得指定排名 | 比赛ID、排名要求 |
| 通过指定题目 | 用户通过了指定的题目 | 题目ID |
| 连续签到 | 用户连续签到达到指定天数 | 天数 |
| 总分达标 | 用户总分达到指定值 | 分数 |

### ✅ 灵活的完成条件
- **全部满足**: 所有任务点都必须完成
- **分组条件**: 支持多分组，每组可设置最少需要完成的任务点数量

### 👥 任务分配
- **自主认领**: 用户可以自己认领任务，可取消
- **管理员分配**: 管理员可以直接分配任务给用户，不可取消

### 📊 统计功能
- 查看任务完成统计
- 按用户查看进度
- 导出数据（CSV/JSON）

## 安装

1. 将插件目录复制到 HydroOJ 的 `packages` 或 `plugins` 目录下
2. 重启 HydroOJ 服务

```bash
# 示例
cp -r task-system /path/to/hydrooj/plugins/
```

## 目录结构

```
task-system/
├── index.ts          # 主插件文件
├── package.json      # 包配置
├── README.md         # 说明文档
└── templates/        # 前端模板
    ├── partials/
    │   └── task_styles.html      # 共享样式
    ├── task_admin_list.html      # 管理员-任务列表
    ├── task_admin_edit.html      # 管理员-创建/编辑任务
    ├── task_admin_assign.html    # 管理员-分配任务
    ├── task_center.html          # 用户-任务中心
    ├── task_my.html              # 用户-我的任务
    ├── task_detail.html          # 任务详情
    └── task_stats.html           # 任务统计
```

## 路由

### 用户端
- `/d/{domainId}/tasks` - 任务中心（浏览可认领的任务）
- `/d/{domainId}/tasks/my` - 我的任务（查看已认领的任务）
- `/d/{domainId}/tasks/{tid}` - 任务详情

### 管理端
- `/d/{domainId}/tasks/admin` - 任务管理列表
- `/d/{domainId}/tasks/admin/create` - 创建任务
- `/d/{domainId}/tasks/admin/{tid}/edit` - 编辑任务
- `/d/{domainId}/tasks/admin/{tid}/assign` - 分配任务
- `/d/{domainId}/tasks/admin/{tid}/stats` - 任务统计

## 权限要求

- 普通用户: 需要登录才能认领任务
- 管理员功能: 需要 `PRIV_EDIT_SYSTEM` 权限

## 数据库集合

插件使用两个 MongoDB 集合：

### task_system
存储任务定义

```typescript
interface TaskDoc {
    _id: ObjectId;
    domainId: string;
    title: string;
    description: string;
    points: TaskPoint[];
    condition: TaskCondition;
    createdAt: Date;
    updatedAt: Date;
    createdBy: number;
    isActive: boolean;
    startDate?: Date;
    endDate?: Date;
    maxAssignments?: number;
}
```

### task_system_assignment
存储用户任务分配

```typescript
interface TaskAssignmentDoc {
    _id: ObjectId;
    domainId: string;
    taskId: ObjectId;
    uid: number;
    assignedBy?: number;
    createdAt: Date;
    completedPoints: string[];
    isCompleted: boolean;
    completedAt?: Date;
    note?: string;
}
```

## 使用示例

### 创建一个 ICPC 参赛资格任务

1. 进入任务管理页面
2. 点击"创建任务"
3. 填写基本信息：
   - 标题: ICPC 2024 参赛资格
   - 描述: 满足以下条件可参加 ICPC 2024 区域赛
4. 添加任务点：
   - AC题目数量 >= 50
   - 参加比赛次数 >= 3
   - 参加指定比赛（训练赛 A）
   - 比赛排名 <= 50（训练赛 B）
5. 设置完成条件：全部满足
6. 保存任务

### 自定义任务点

如需添加新的任务点预设，在 `index.ts` 中的 `taskPointPresets` 对象中添加：

```typescript
const taskPointPresets = {
    // ... 现有预设
    
    my_custom_preset: {
        id: 'my_custom_preset',
        name: '自定义任务点',
        description: '描述信息',
        params: [
            { name: 'param1', type: 'number', label: '参数1', required: true }
        ],
        async checker(ctx, params) {
            // 实现检查逻辑
            return {
                completed: true,
                current: 10,
                target: 10,
                details: '完成详情'
            };
        }
    }
};
```

## UI 设计

- 采用天蓝色 (#0ea5e9) 为主色调
- 参考 Shadcn UI 设计风格
- 响应式布局，支持移动端

## 许可证

MIT License

## 作者

CAUC OJ Team
