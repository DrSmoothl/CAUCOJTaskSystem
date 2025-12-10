// @ts-nocheck
import {
    db, Handler, param, PRIV, Types, UserModel, NotFoundError, PermissionError,
    RecordModel, DocumentModel, Context, ObjectId
} from 'hydrooj';

// ============ 类型声明 ============
export interface TaskPointResult {
    completed: boolean;
    current: number;
    target: number;
    details?: string;
}

export interface TaskCheckContext {
    userId: number;
    domainId: string;
    startDate?: Date;
    endDate?: Date;
}

export interface TaskPointPreset {
    id: string;
    name: string;
    description: string;
    params: {
        name: string;
        type: 'number' | 'string' | 'date' | 'contest_select' | 'problem_select' | 'pat_level_select' | 'pat_season_select';
        label: string;
        default?: any;
        required?: boolean;
        options?: { value: string; label: string }[];  // 用于选择类型
    }[];
    checker: (ctx: TaskCheckContext, params: Record<string, any>) => Promise<TaskPointResult>;
}

export interface TaskPoint {
    id: string;
    presetId: string;
    name: string;
    params: Record<string, any>;
    weight?: number;
}

export interface TaskConditionGroup {
    points: string[];
    require: number;
}

export interface TaskCondition {
    type: 'all' | 'groups';
    groups?: TaskConditionGroup[];
}

export interface TaskDoc {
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
    currentAssignments?: number;
}

export interface TaskAssignmentDoc {
    _id: ObjectId;
    domainId: string;
    taskId: ObjectId;
    userId: number;
    assignedBy: number;
    assignedAt: Date;
    canCancel: boolean;
    status: 'pending' | 'completed' | 'cancelled';
    completedAt?: Date;
    progress?: Record<string, TaskPointResult>;
}

// PAT 比赛分数记录
export interface PATScoreDoc {
    _id: ObjectId;
    domainId: string;
    userId: number;
    level: 'advanced' | 'basic';  // 甲级/乙级
    year: number;
    season: 'spring' | 'summer' | 'autumn' | 'winter';
    score: number;
    createdAt: Date;
    createdBy: number;
    updatedAt?: Date;
    updatedBy?: number;
}

// 天梯赛分数记录
export interface GPLTScoreDoc {
    _id: ObjectId;
    domainId: string;
    userId: number;
    level: 'school' | 'national';  // 校赛/国赛
    year: number;
    score: number;
    rank?: number;  // 可选的排名
    createdAt: Date;
    createdBy: number;
    updatedAt?: Date;
    updatedBy?: number;
}

// CSP 认证分数记录
export interface CSPScoreDoc {
    _id: ObjectId;
    domainId: string;
    userId: number;
    round: number;  // 第几次认证
    score: number;
    createdAt: Date;
    createdBy: number;
    updatedAt?: Date;
    updatedBy?: number;
}

// 声明扩展 hydro 类型
declare module 'hydrooj' {
    interface Model {
        taskSystem: typeof TaskSystemModel;
        contestScore: typeof ContestScoreModel;
    }
    interface Collections {
        task_system: TaskDoc;
        task_system_assignment: TaskAssignmentDoc;
        contest_score_pat: PATScoreDoc;
        contest_score_gplt: GPLTScoreDoc;
        contest_score_csp: CSPScoreDoc;
    }
}

// 数据库集合
const collTask = db.collection('task_system');
const collTaskAssignment = db.collection('task_system_assignment');
const collPATScore = db.collection('contest_score_pat');
const collGPLTScore = db.collection('contest_score_gplt');
const collCSPScore = db.collection('contest_score_csp');

// ============ 任务点预设实现 ============
const taskPointPresets: Record<string, TaskPointPreset> = {
    // 预设1: AC题目数量
    ac_count: {
        id: 'ac_count',
        name: 'AC题目数量',
        description: '用户AC的题目数量达到指定值',
        params: [
            { name: 'count', type: 'number', label: '需要AC的题目数', default: 10, required: true },
            { name: 'startDate', type: 'date', label: '开始日期(可选)', required: false },
            { name: 'endDate', type: 'date', label: '结束日期(可选)', required: false }
        ],
        async checker(ctx, params) {
            const query: any = {
                domainId: ctx.domainId,
                uid: ctx.userId,
                status: 1
            };
            
            if (params.startDate) {
                query._id = query._id || {};
                query._id.$gte = new ObjectId(Math.floor(new Date(params.startDate).getTime() / 1000).toString(16) + '0000000000000000');
            }
            if (params.endDate) {
                query._id = query._id || {};
                query._id.$lte = new ObjectId(Math.floor(new Date(params.endDate).getTime() / 1000).toString(16) + 'ffffffffffffffff');
            }
            
            const records = await RecordModel.coll.distinct('pid', query);
            const current = records.length;
            const target = params.count;
            
            return {
                completed: current >= target,
                current,
                target,
                details: `已AC ${current}/${target} 题`
            };
        }
    },

    // 预设2: 提交次数
    submit_count: {
        id: 'submit_count',
        name: '提交次数',
        description: '用户提交代码的次数达到指定值',
        params: [
            { name: 'count', type: 'number', label: '需要提交的次数', default: 50, required: true },
            { name: 'startDate', type: 'date', label: '开始日期(可选)', required: false },
            { name: 'endDate', type: 'date', label: '结束日期(可选)', required: false }
        ],
        async checker(ctx, params) {
            const query: any = {
                domainId: ctx.domainId,
                uid: ctx.userId
            };
            
            if (params.startDate) {
                query._id = query._id || {};
                query._id.$gte = new ObjectId(Math.floor(new Date(params.startDate).getTime() / 1000).toString(16) + '0000000000000000');
            }
            if (params.endDate) {
                query._id = query._id || {};
                query._id.$lte = new ObjectId(Math.floor(new Date(params.endDate).getTime() / 1000).toString(16) + 'ffffffffffffffff');
            }
            
            const current = await RecordModel.coll.countDocuments(query);
            const target = params.count;
            
            return {
                completed: current >= target,
                current,
                target,
                details: `已提交 ${current}/${target} 次`
            };
        }
    },

    // 预设3: 参加比赛次数
    contest_participate: {
        id: 'contest_participate',
        name: '参加比赛次数',
        description: '用户参加比赛的次数达到指定值',
        params: [
            { name: 'count', type: 'number', label: '需要参加的比赛次数', default: 3, required: true },
            { name: 'startDate', type: 'date', label: '开始日期(可选)', required: false },
            { name: 'endDate', type: 'date', label: '结束日期(可选)', required: false }
        ],
        async checker(ctx, params) {
            const tsdocs = await DocumentModel.collStatus.find({
                domainId: ctx.domainId,
                uid: ctx.userId,
                docType: DocumentModel.TYPE_CONTEST,
                attend: 1
            }).toArray();
            
            let count = tsdocs.length;
            
            if (params.startDate || params.endDate) {
                const contestIds = tsdocs.map(t => t.docId);
                const contests = await DocumentModel.coll.find({
                    domainId: ctx.domainId,
                    docType: DocumentModel.TYPE_CONTEST,
                    docId: { $in: contestIds }
                }).toArray();
                
                count = contests.filter(c => {
                    const beginAt = c.beginAt?.getTime() || 0;
                    if (params.startDate && beginAt < new Date(params.startDate).getTime()) return false;
                    if (params.endDate && beginAt > new Date(params.endDate).getTime()) return false;
                    return true;
                }).length;
            }
            
            const target = params.count;
            return {
                completed: count >= target,
                current: count,
                target,
                details: `已参加 ${count}/${target} 场比赛`
            };
        }
    },

    // 预设4: 特定比赛参加
    specific_contest: {
        id: 'specific_contest',
        name: '参加特定比赛',
        description: '用户参加了指定的比赛',
        params: [
            { name: 'contestId', type: 'string', label: '比赛ID', required: true }
        ],
        async checker(ctx, params) {
            const contestId = new ObjectId(params.contestId);
            const tsdoc = await DocumentModel.collStatus.findOne({
                domainId: ctx.domainId,
                uid: ctx.userId,
                docType: DocumentModel.TYPE_CONTEST,
                docId: contestId,
                attend: 1
            });
            
            return {
                completed: !!tsdoc,
                current: tsdoc ? 1 : 0,
                target: 1,
                details: tsdoc ? '已参加该比赛' : '未参加该比赛'
            };
        }
    },

    // 预设5: 比赛排名
    contest_rank: {
        id: 'contest_rank',
        name: '比赛排名',
        description: '用户在指定比赛中获得指定排名以内',
        params: [
            { name: 'contestId', type: 'string', label: '比赛ID', required: true },
            { name: 'rank', type: 'number', label: '最低排名要求', default: 10, required: true }
        ],
        async checker(ctx, params) {
            const contestId = new ObjectId(params.contestId);
            const tsdoc = await DocumentModel.collStatus.findOne({
                domainId: ctx.domainId,
                uid: ctx.userId,
                docType: DocumentModel.TYPE_CONTEST,
                docId: contestId
            });
            
            if (!tsdoc || !tsdoc.rank) {
                return {
                    completed: false,
                    current: 0,
                    target: params.rank,
                    details: '未参加该比赛或无排名'
                };
            }
            
            return {
                completed: tsdoc.rank <= params.rank,
                current: tsdoc.rank,
                target: params.rank,
                details: `当前排名: ${tsdoc.rank}, 目标: ${params.rank}名以内`
            };
        }
    },

    // 预设6: AC特定题目
    specific_problem: {
        id: 'specific_problem',
        name: 'AC特定题目',
        description: '用户AC了指定的题目',
        params: [
            { name: 'problemId', type: 'number', label: '题目ID', required: true }
        ],
        async checker(ctx, params) {
            const psdoc = await DocumentModel.collStatus.findOne({
                domainId: ctx.domainId,
                uid: ctx.userId,
                docType: DocumentModel.TYPE_PROBLEM,
                docId: params.problemId,
                status: 1
            });
            
            return {
                completed: !!psdoc,
                current: psdoc ? 1 : 0,
                target: 1,
                details: psdoc ? '已AC该题目' : '未AC该题目'
            };
        }
    },

    // 预设7: 连续活跃天数
    continuous_checkin: {
        id: 'continuous_checkin',
        name: '连续活跃天数',
        description: '用户连续提交代码的天数达到指定值',
        params: [
            { name: 'days', type: 'number', label: '需要连续活跃的天数', default: 7, required: true }
        ],
        async checker(ctx, params) {
            const records = await RecordModel.coll.find({
                domainId: ctx.domainId,
                uid: ctx.userId
            }).sort({ _id: -1 }).limit(1000).toArray();
            
            if (records.length === 0) {
                return {
                    completed: false,
                    current: 0,
                    target: params.days,
                    details: '暂无提交记录'
                };
            }
            
            const days = new Set<string>();
            records.forEach(r => {
                const date = r._id.getTimestamp().toISOString().split('T')[0];
                days.add(date);
            });
            
            const sortedDays = Array.from(days).sort().reverse();
            let maxContinuous = 1;
            let currentContinuous = 1;
            
            for (let i = 1; i < sortedDays.length; i++) {
                const prev = new Date(sortedDays[i - 1]!);
                const curr = new Date(sortedDays[i]!);
                const diff = (prev.getTime() - curr.getTime()) / (1000 * 60 * 60 * 24);
                
                if (diff === 1) {
                    currentContinuous++;
                    maxContinuous = Math.max(maxContinuous, currentContinuous);
                } else {
                    currentContinuous = 1;
                }
            }
            
            return {
                completed: maxContinuous >= params.days,
                current: maxContinuous,
                target: params.days,
                details: `最长连续活跃 ${maxContinuous} 天`
            };
        }
    },

    // 预设8: 累计得分
    total_score: {
        id: 'total_score',
        name: '累计得分',
        description: '用户在比赛中累计得分达到指定值',
        params: [
            { name: 'score', type: 'number', label: '需要达到的总分', default: 500, required: true },
            { name: 'startDate', type: 'date', label: '开始日期(可选)', required: false },
            { name: 'endDate', type: 'date', label: '结束日期(可选)', required: false }
        ],
        async checker(ctx, params) {
            const query: any = {
                domainId: ctx.domainId,
                uid: ctx.userId,
                score: { $gt: 0 }
            };
            
            if (params.startDate) {
                query._id = query._id || {};
                query._id.$gte = new ObjectId(Math.floor(new Date(params.startDate).getTime() / 1000).toString(16) + '0000000000000000');
            }
            if (params.endDate) {
                query._id = query._id || {};
                query._id.$lte = new ObjectId(Math.floor(new Date(params.endDate).getTime() / 1000).toString(16) + 'ffffffffffffffff');
            }
            
            const records = await RecordModel.coll.find(query).toArray();
            const totalScore = records.reduce((sum, r) => sum + (r.score || 0), 0);
            
            return {
                completed: totalScore >= params.score,
                current: totalScore,
                target: params.score,
                details: `累计得分 ${totalScore}/${params.score}`
            };
        }
    },

    // 预设9: PAT指定考试分数
    pat_specific_exam: {
        id: 'pat_specific_exam',
        name: 'PAT指定考试分数',
        description: '用户在指定的PAT考试中达到指定分数以上',
        params: [
            { 
                name: 'level', 
                type: 'pat_level_select', 
                label: 'PAT等级', 
                default: 'advanced', 
                required: true,
                options: [
                    { value: 'advanced', label: '甲级' },
                    { value: 'basic', label: '乙级' }
                ]
            },
            { name: 'year', type: 'number', label: '考试年份', default: new Date().getFullYear(), required: true },
            { 
                name: 'season', 
                type: 'pat_season_select', 
                label: '考试季节', 
                default: 'winter', 
                required: true,
                options: [
                    { value: 'spring', label: '春季' },
                    { value: 'summer', label: '夏季' },
                    { value: 'autumn', label: '秋季' },
                    { value: 'winter', label: '冬季' }
                ]
            },
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 60, required: true }
        ],
        async checker(ctx, params) {
            const scoreDoc = await collPATScore.findOne({
                domainId: ctx.domainId,
                userId: ctx.userId,
                level: params.level,
                year: params.year,
                season: params.season
            });
            
            const levelName = params.level === 'advanced' ? '甲级' : '乙级';
            const seasonName = { spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季' }[params.season] || params.season;
            const examName = `${params.year}年PAT${seasonName}${levelName}`;
            
            if (!scoreDoc) {
                return {
                    completed: false,
                    current: 0,
                    target: params.minScore,
                    details: `未参加${examName}考试`
                };
            }
            
            return {
                completed: scoreDoc.score >= params.minScore,
                current: scoreDoc.score,
                target: params.minScore,
                details: `${examName}: ${scoreDoc.score}分 (要求≥${params.minScore}分)`
            };
        }
    },

    // 预设10: PAT任意考试达标
    pat_any_score: {
        id: 'pat_any_score',
        name: 'PAT任意考试达标',
        description: '用户有任意一场PAT考试达到指定分数以上即可',
        params: [
            { 
                name: 'level', 
                type: 'pat_level_select', 
                label: 'PAT等级', 
                default: 'advanced', 
                required: true,
                options: [
                    { value: 'advanced', label: '甲级' },
                    { value: 'basic', label: '乙级' }
                ]
            },
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 60, required: true }
        ],
        async checker(ctx, params) {
            const levelName = params.level === 'advanced' ? '甲级' : '乙级';
            
            // 查找该用户所有符合等级的PAT成绩中最高分
            const bestScore = await collPATScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId,
                    level: params.level,
                    score: { $gte: params.minScore }
                },
                { sort: { score: -1 } }
            );
            
            if (bestScore) {
                const seasonName = { spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季' }[bestScore.season] || bestScore.season;
                return {
                    completed: true,
                    current: bestScore.score,
                    target: params.minScore,
                    details: `PAT${levelName}最佳成绩: ${bestScore.year}年${seasonName} ${bestScore.score}分 ✓`
                };
            }
            
            // 查找该用户的最高分（即使没有达标）
            const highestScore = await collPATScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId,
                    level: params.level
                },
                { sort: { score: -1 } }
            );
            
            if (highestScore) {
                const seasonName = { spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季' }[highestScore.season] || highestScore.season;
                return {
                    completed: false,
                    current: highestScore.score,
                    target: params.minScore,
                    details: `PAT${levelName}最佳成绩: ${highestScore.year}年${seasonName} ${highestScore.score}分 (要求≥${params.minScore}分)`
                };
            }
            
            return {
                completed: false,
                current: 0,
                target: params.minScore,
                details: `未参加任何PAT${levelName}考试`
            };
        }
    },

    // 预设11: GPLT天梯赛指定年份分数
    gplt_specific_year: {
        id: 'gplt_specific_year',
        name: '天梯赛指定年份分数',
        description: '用户在指定年份的天梯赛中达到指定分数以上',
        params: [
            { 
                name: 'level', 
                type: 'pat_level_select', 
                label: '比赛级别', 
                default: 'school', 
                required: true,
                options: [
                    { value: 'school', label: '校赛' },
                    { value: 'national', label: '国赛' }
                ]
            },
            { name: 'year', type: 'number', label: '比赛年份', default: new Date().getFullYear(), required: true },
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 100, required: true }
        ],
        async checker(ctx, params) {
            const scoreDoc = await collGPLTScore.findOne({
                domainId: ctx.domainId,
                userId: ctx.userId,
                level: params.level,
                year: params.year
            });
            
            const levelName = params.level === 'school' ? '校赛' : '国赛';
            const contestName = `${params.year}年天梯赛${levelName}`;
            
            if (!scoreDoc) {
                return {
                    completed: false,
                    current: 0,
                    target: params.minScore,
                    details: `未参加${contestName}`
                };
            }
            
            return {
                completed: scoreDoc.score >= params.minScore,
                current: scoreDoc.score,
                target: params.minScore,
                details: `${contestName}: ${scoreDoc.score}分 (要求≥${params.minScore}分)`
            };
        }
    },

    // 预设12: GPLT天梯赛任意年份达标
    gplt_any_score: {
        id: 'gplt_any_score',
        name: '天梯赛任意年份达标',
        description: '用户有任意一年天梯赛达到指定分数以上即可',
        params: [
            { 
                name: 'level', 
                type: 'pat_level_select', 
                label: '比赛级别', 
                default: 'school', 
                required: true,
                options: [
                    { value: 'school', label: '校赛' },
                    { value: 'national', label: '国赛' }
                ]
            },
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 100, required: true }
        ],
        async checker(ctx, params) {
            const levelName = params.level === 'school' ? '校赛' : '国赛';
            
            // 查找该用户所有符合级别的天梯赛成绩中达标的最高分
            const bestScore = await collGPLTScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId,
                    level: params.level,
                    score: { $gte: params.minScore }
                },
                { sort: { score: -1 } }
            );
            
            if (bestScore) {
                return {
                    completed: true,
                    current: bestScore.score,
                    target: params.minScore,
                    details: `天梯赛${levelName}最佳成绩: ${bestScore.year}年 ${bestScore.score}分 ✓`
                };
            }
            
            // 查找该用户的最高分（即使没有达标）
            const highestScore = await collGPLTScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId,
                    level: params.level
                },
                { sort: { score: -1 } }
            );
            
            if (highestScore) {
                return {
                    completed: false,
                    current: highestScore.score,
                    target: params.minScore,
                    details: `天梯赛${levelName}最佳成绩: ${highestScore.year}年 ${highestScore.score}分 (要求≥${params.minScore}分)`
                };
            }
            
            return {
                completed: false,
                current: 0,
                target: params.minScore,
                details: `未参加任何天梯赛${levelName}`
            };
        }
    },

    // 预设13: CSP指定次数分数
    csp_specific_round: {
        id: 'csp_specific_round',
        name: 'CSP指定次数分数',
        description: '用户在指定次数的CSP认证中达到指定分数以上',
        params: [
            { name: 'round', type: 'number', label: '认证次数（第几次）', default: 37, required: true },
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 200, required: true }
        ],
        async checker(ctx, params) {
            const scoreDoc = await collCSPScore.findOne({
                domainId: ctx.domainId,
                userId: ctx.userId,
                round: params.round
            });
            
            const roundName = `第${params.round}次CSP认证`;
            
            if (!scoreDoc) {
                return {
                    completed: false,
                    current: 0,
                    target: params.minScore,
                    details: `未参加${roundName}`
                };
            }
            
            return {
                completed: scoreDoc.score >= params.minScore,
                current: scoreDoc.score,
                target: params.minScore,
                details: `${roundName}: ${scoreDoc.score}分 (要求≥${params.minScore}分)`
            };
        }
    },

    // 预设14: CSP任意次数达标
    csp_any_score: {
        id: 'csp_any_score',
        name: 'CSP任意次数达标',
        description: '用户有任意一次CSP认证达到指定分数以上即可',
        params: [
            { name: 'minScore', type: 'number', label: '最低分数要求', default: 200, required: true }
        ],
        async checker(ctx, params) {
            // 查找该用户所有CSP成绩中达标的最高分
            const bestScore = await collCSPScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId,
                    score: { $gte: params.minScore }
                },
                { sort: { score: -1 } }
            );
            
            if (bestScore) {
                return {
                    completed: true,
                    current: bestScore.score,
                    target: params.minScore,
                    details: `CSP最佳成绩: 第${bestScore.round}次 ${bestScore.score}分 ✓`
                };
            }
            
            // 查找该用户的最高分（即使没有达标）
            const highestScore = await collCSPScore.findOne(
                {
                    domainId: ctx.domainId,
                    userId: ctx.userId
                },
                { sort: { score: -1 } }
            );
            
            if (highestScore) {
                return {
                    completed: false,
                    current: highestScore.score,
                    target: params.minScore,
                    details: `CSP最佳成绩: 第${highestScore.round}次 ${highestScore.score}分 (要求≥${params.minScore}分)`
                };
            }
            
            return {
                completed: false,
                current: 0,
                target: params.minScore,
                details: `未参加任何CSP认证`
            };
        }
    }
};

// ============ 任务模型 ============
class TaskSystemModel {
    static async createTask(domainId: string, task: Partial<TaskDoc>): Promise<ObjectId> {
        const now = new Date();
        const doc: TaskDoc = {
            _id: new ObjectId(),
            domainId,
            title: task.title || '',
            description: task.description || '',
            points: task.points || [],
            condition: task.condition || { type: 'all' },
            createdAt: now,
            updatedAt: now,
            createdBy: task.createdBy || 0,
            isActive: task.isActive !== false,
            startDate: task.startDate,
            endDate: task.endDate,
            maxAssignments: task.maxAssignments,
            currentAssignments: 0
        };
        await collTask.insertOne(doc);
        return doc._id;
    }

    static async getTask(domainId: string, taskId: ObjectId): Promise<TaskDoc | null> {
        return await collTask.findOne({ domainId, _id: taskId });
    }

    static async getTaskList(domainId: string, query: any = {}, page: number = 1, pageSize: number = 20) {
        const cursor = collTask.find({ domainId, ...query }).sort({ _id: -1 });
        const count = await collTask.countDocuments({ domainId, ...query });
        const docs = await cursor.skip((page - 1) * pageSize).limit(pageSize).toArray();
        return { docs, count, page, pageSize };
    }

    static async updateTask(domainId: string, taskId: ObjectId, update: Partial<TaskDoc>) {
        update.updatedAt = new Date();
        return await collTask.updateOne({ domainId, _id: taskId }, { $set: update });
    }

    static async deleteTask(domainId: string, taskId: ObjectId) {
        await collTask.deleteOne({ domainId, _id: taskId });
        await collTaskAssignment.deleteMany({ domainId, taskId });
    }

    static async assignTask(domainId: string, taskId: ObjectId, userId: number, assignedBy: number): Promise<ObjectId> {
        const existing = await collTaskAssignment.findOne({
            domainId,
            taskId,
            userId,
            status: { $ne: 'cancelled' }
        });

        if (existing) {
            if (assignedBy !== 0 && existing.canCancel) {
                await collTaskAssignment.updateOne(
                    { _id: existing._id },
                    { $set: { canCancel: false, assignedBy } }
                );
            }
            return existing._id;
        }

        const task = await this.getTask(domainId, taskId);
        if (!task) throw new NotFoundError('任务不存在');
        
        if (task.maxAssignments && (task.currentAssignments || 0) >= task.maxAssignments) {
            throw new Error('该任务认领数已满');
        }

        const doc: TaskAssignmentDoc = {
            _id: new ObjectId(),
            domainId,
            taskId,
            userId,
            assignedBy,
            assignedAt: new Date(),
            canCancel: assignedBy === 0,
            status: 'pending',
            progress: {}
        };

        await collTaskAssignment.insertOne(doc);
        await collTask.updateOne({ _id: taskId }, { $inc: { currentAssignments: 1 } });
        
        return doc._id;
    }

    static async cancelAssignment(domainId: string, assignmentId: ObjectId, userId: number) {
        const assignment = await collTaskAssignment.findOne({ _id: assignmentId, domainId });
        if (!assignment) throw new NotFoundError('任务分配不存在');
        if (assignment.userId !== userId) throw new PermissionError('无权操作');
        if (!assignment.canCancel) throw new Error('该任务不可取消');
        
        await collTaskAssignment.updateOne(
            { _id: assignmentId },
            { $set: { status: 'cancelled' } }
        );
        await collTask.updateOne({ _id: assignment.taskId }, { $inc: { currentAssignments: -1 } });
    }

    static async getUserAssignments(domainId: string, userId: number, status?: string) {
        const query: any = { domainId, userId };
        if (status) query.status = status;
        return await collTaskAssignment.find(query).toArray();
    }

    static async getTaskAssignments(domainId: string, taskId: ObjectId) {
        return await collTaskAssignment.find({ domainId, taskId }).toArray();
    }

    static async checkTaskCompletion(domainId: string, assignmentId: ObjectId): Promise<{
        completed: boolean;
        progress: Record<string, TaskPointResult>;
        conditionMet: boolean;
    }> {
        const assignment = await collTaskAssignment.findOne({ _id: assignmentId });
        if (!assignment) throw new NotFoundError('任务分配不存在');

        const task = await this.getTask(domainId, assignment.taskId);
        if (!task) throw new NotFoundError('任务不存在');

        const ctx: TaskCheckContext = {
            userId: assignment.userId,
            domainId,
            startDate: task.startDate,
            endDate: task.endDate
        };

        const progress: Record<string, TaskPointResult> = {};
        
        for (const point of task.points) {
            const preset = taskPointPresets[point.presetId];
            if (preset) {
                progress[point.id] = await preset.checker(ctx, point.params);
            }
        }

        let conditionMet = false;
        if (task.condition.type === 'all') {
            conditionMet = Object.values(progress).every(p => p.completed);
        } else if (task.condition.type === 'groups' && task.condition.groups) {
            conditionMet = task.condition.groups.every(group => {
                const completedCount = group.points.filter(pid => progress[pid]?.completed).length;
                return completedCount >= group.require;
            });
        }

        const update: any = { progress };
        if (conditionMet && assignment.status === 'pending') {
            update.status = 'completed';
            update.completedAt = new Date();
        }

        await collTaskAssignment.updateOne({ _id: assignmentId }, { $set: update });

        return { completed: conditionMet, progress, conditionMet };
    }

    static getPresets() {
        return taskPointPresets;
    }
}

// ============ 比赛分数管理模型 ============
class ContestScoreModel {
    // ============ PAT 分数管理 ============
    static async getPATScores(domainId: string, level: 'advanced' | 'basic', filter: any = {}, page = 1, pageSize = 50) {
        const query = { domainId, level, ...filter };
        const cursor = collPATScore.find(query)
            .sort({ year: -1, season: 1, userId: 1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize);
        const [docs, count] = await Promise.all([
            cursor.toArray(),
            collPATScore.countDocuments(query)
        ]);
        return { docs, count, pageSize };
    }

    static async getPATScoresByUser(domainId: string, userId: number) {
        return collPATScore.find({ domainId, userId }).sort({ year: -1, season: 1 }).toArray();
    }

    static async getPATScore(domainId: string, id: ObjectId) {
        return collPATScore.findOne({ domainId, _id: id });
    }

    static async addPATScore(domainId: string, data: {
        userId: number;
        level: 'advanced' | 'basic';
        year: number;
        season: 'spring' | 'summer' | 'autumn' | 'winter';
        score: number;
        createdBy: number;
    }) {
        // 检查是否已存在相同记录
        const existing = await collPATScore.findOne({
            domainId,
            userId: data.userId,
            level: data.level,
            year: data.year,
            season: data.season
        });
        if (existing) {
            // 更新已有记录
            await collPATScore.updateOne(
                { _id: existing._id },
                { $set: { score: data.score, updatedAt: new Date(), updatedBy: data.createdBy } }
            );
            return existing._id;
        }
        
        const doc: PATScoreDoc = {
            _id: new ObjectId(),
            domainId,
            userId: data.userId,
            level: data.level,
            year: data.year,
            season: data.season,
            score: data.score,
            createdAt: new Date(),
            createdBy: data.createdBy
        };
        await collPATScore.insertOne(doc);
        return doc._id;
    }

    static async updatePATScore(domainId: string, id: ObjectId, data: {
        year?: number;
        season?: 'spring' | 'summer' | 'autumn' | 'winter';
        score: number;
        updatedBy: number;
    }) {
        const updateData: any = { score: data.score, updatedAt: new Date(), updatedBy: data.updatedBy };
        if (data.year !== undefined) updateData.year = data.year;
        if (data.season !== undefined) updateData.season = data.season;
        await collPATScore.updateOne(
            { domainId, _id: id },
            { $set: updateData }
        );
    }

    static async deletePATScore(domainId: string, id: ObjectId) {
        await collPATScore.deleteOne({ domainId, _id: id });
    }

    static async getUserPATBestScore(domainId: string, userId: number, level?: 'advanced' | 'basic') {
        const query: any = { domainId, userId };
        if (level) query.level = level;
        const scores = await collPATScore.find(query).toArray();
        if (scores.length === 0) return null;
        return Math.max(...scores.map(s => s.score));
    }

    static async getUserPATScoreCount(domainId: string, userId: number, minScore?: number, level?: 'advanced' | 'basic') {
        const query: any = { domainId, userId };
        if (level) query.level = level;
        if (minScore !== undefined) query.score = { $gte: minScore };
        return collPATScore.countDocuments(query);
    }

    // ============ GPLT 天梯赛分数管理 ============
    static async getGPLTScores(domainId: string, level: 'school' | 'national', filter: any = {}, page = 1, pageSize = 50) {
        const query = { domainId, level, ...filter };
        const cursor = collGPLTScore.find(query)
            .sort({ year: -1, userId: 1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize);
        const [docs, count] = await Promise.all([
            cursor.toArray(),
            collGPLTScore.countDocuments(query)
        ]);
        return { docs, count, pageSize };
    }

    static async getGPLTScoresByUser(domainId: string, userId: number) {
        return collGPLTScore.find({ domainId, userId }).sort({ year: -1 }).toArray();
    }

    static async getGPLTScore(domainId: string, id: ObjectId) {
        return collGPLTScore.findOne({ domainId, _id: id });
    }

    static async addGPLTScore(domainId: string, data: {
        userId: number;
        level: 'school' | 'national';
        year: number;
        score: number;
        rank?: number;
        createdBy: number;
    }) {
        // 检查是否已存在相同记录
        const existing = await collGPLTScore.findOne({
            domainId,
            userId: data.userId,
            level: data.level,
            year: data.year
        });
        if (existing) {
            // 更新已有记录
            const updateData: any = { score: data.score, updatedAt: new Date(), updatedBy: data.createdBy };
            if (data.rank !== undefined) updateData.rank = data.rank;
            await collGPLTScore.updateOne(
                { _id: existing._id },
                { $set: updateData }
            );
            return existing._id;
        }
        
        const doc: GPLTScoreDoc = {
            _id: new ObjectId(),
            domainId,
            userId: data.userId,
            level: data.level,
            year: data.year,
            score: data.score,
            rank: data.rank,
            createdAt: new Date(),
            createdBy: data.createdBy
        };
        await collGPLTScore.insertOne(doc);
        return doc._id;
    }

    static async updateGPLTScore(domainId: string, id: ObjectId, data: {
        year?: number;
        score: number;
        rank?: number;
        updatedBy: number;
    }) {
        const updateData: any = { score: data.score, updatedAt: new Date(), updatedBy: data.updatedBy };
        if (data.year !== undefined) updateData.year = data.year;
        if (data.rank !== undefined) updateData.rank = data.rank;
        await collGPLTScore.updateOne(
            { domainId, _id: id },
            { $set: updateData }
        );
    }

    static async deleteGPLTScore(domainId: string, id: ObjectId) {
        await collGPLTScore.deleteOne({ domainId, _id: id });
    }

    static async getUserGPLTBestScore(domainId: string, userId: number, level?: 'school' | 'national') {
        const query: any = { domainId, userId };
        if (level) query.level = level;
        const scores = await collGPLTScore.find(query).toArray();
        if (scores.length === 0) return null;
        return Math.max(...scores.map(s => s.score));
    }

    // ============ CSP 认证分数管理 ============
    static async getCSPScores(domainId: string, filter: any = {}, page = 1, pageSize = 50) {
        const query = { domainId, ...filter };
        const cursor = collCSPScore.find(query)
            .sort({ round: -1, userId: 1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize);
        const [docs, count] = await Promise.all([
            cursor.toArray(),
            collCSPScore.countDocuments(query)
        ]);
        return { docs, count, pageSize };
    }

    static async getCSPScoresByUser(domainId: string, userId: number) {
        return collCSPScore.find({ domainId, userId }).sort({ round: -1 }).toArray();
    }

    static async getCSPScore(domainId: string, id: ObjectId) {
        return collCSPScore.findOne({ domainId, _id: id });
    }

    static async addCSPScore(domainId: string, data: {
        userId: number;
        round: number;
        score: number;
        createdBy: number;
    }) {
        // 检查是否已存在相同记录
        const existing = await collCSPScore.findOne({
            domainId,
            userId: data.userId,
            round: data.round
        });
        if (existing) {
            // 更新已有记录
            await collCSPScore.updateOne(
                { _id: existing._id },
                { $set: { score: data.score, updatedAt: new Date(), updatedBy: data.createdBy } }
            );
            return existing._id;
        }
        
        const doc: CSPScoreDoc = {
            _id: new ObjectId(),
            domainId,
            userId: data.userId,
            round: data.round,
            score: data.score,
            createdAt: new Date(),
            createdBy: data.createdBy
        };
        await collCSPScore.insertOne(doc);
        return doc._id;
    }

    static async updateCSPScore(domainId: string, id: ObjectId, data: {
        round?: number;
        score: number;
        updatedBy: number;
    }) {
        const updateData: any = { score: data.score, updatedAt: new Date(), updatedBy: data.updatedBy };
        if (data.round !== undefined) updateData.round = data.round;
        await collCSPScore.updateOne(
            { domainId, _id: id },
            { $set: updateData }
        );
    }

    static async deleteCSPScore(domainId: string, id: ObjectId) {
        await collCSPScore.deleteOne({ domainId, _id: id });
    }

    static async getUserCSPBestScore(domainId: string, userId: number) {
        const scores = await collCSPScore.find({ domainId, userId }).toArray();
        if (scores.length === 0) return null;
        return Math.max(...scores.map(s => s.score));
    }

    // 搜索用户
    static async searchUsers(domainId: string, keyword: string, limit = 20) {
        const regex = new RegExp(keyword, 'i');
        const users = await UserModel.coll.find({
            $or: [
                { uname: regex },
                { mail: regex }
            ]
        }).limit(limit).toArray();
        return users.map(u => ({ _id: u._id, uname: u.uname, mail: u.mail }));
    }
}

// ============ 路由处理器 ============

class TaskAdminListHandler extends Handler {
    async get({ domainId }: any, page = 1) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        const { docs, count, pageSize } = await TaskSystemModel.getTaskList(domainId, {}, page);
        
        const uids = [...new Set(docs.map(d => d.createdBy))];
        const udict = await UserModel.getList(domainId, uids);

        this.response.template = 'task_admin_list.html';
        this.response.body = {
            tasks: docs,
            udict,
            page,
            pageCount: Math.ceil(count / pageSize),
            presets: TaskSystemModel.getPresets()
        };
    }
}

class TaskAdminCreateHandler extends Handler {
    async get() {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        this.response.template = 'task_admin_edit.html';
        this.response.body = {
            task: null,
            presets: TaskSystemModel.getPresets(),
            isEdit: false
        };
    }

    @param('title', Types.Title)
    @param('description', Types.Content)
    @param('points', Types.Content)
    @param('condition', Types.Content)
    @param('isActive', Types.Boolean)
    @param('startDate', Types.String, true)
    @param('endDate', Types.String, true)
    @param('maxAssignments', Types.Int, true)
    async post(domainId: string, title: string, description: string, pointsJson: string, conditionJson: string, isActive: boolean, startDate?: string, endDate?: string, maxAssignments?: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        const points = JSON.parse(pointsJson);
        const condition = JSON.parse(conditionJson);
        
        await TaskSystemModel.createTask(domainId, {
            title,
            description,
            points,
            condition,
            isActive,
            startDate: startDate ? new Date(startDate) : undefined,
            endDate: endDate ? new Date(endDate) : undefined,
            maxAssignments,
            createdBy: this.user._id
        });

        this.response.redirect = this.url('task_admin_list');
    }
}

class TaskAdminEditHandler extends Handler {
    @param('taskId', Types.ObjectId)
    async get(domainId: string, taskId: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        const task = await TaskSystemModel.getTask(domainId, taskId);
        if (!task) throw new NotFoundError('任务不存在');

        this.response.template = 'task_admin_edit.html';
        this.response.body = {
            task,
            presets: TaskSystemModel.getPresets(),
            isEdit: true
        };
    }

    @param('taskId', Types.ObjectId)
    @param('title', Types.Title)
    @param('description', Types.Content)
    @param('points', Types.Content)
    @param('condition', Types.Content)
    @param('isActive', Types.Boolean)
    @param('startDate', Types.String, true)
    @param('endDate', Types.String, true)
    @param('maxAssignments', Types.Int, true)
    async post(domainId: string, taskId: ObjectId, title: string, description: string, pointsJson: string, conditionJson: string, isActive: boolean, startDate?: string, endDate?: string, maxAssignments?: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        const points = JSON.parse(pointsJson);
        const condition = JSON.parse(conditionJson);
        
        await TaskSystemModel.updateTask(domainId, taskId, {
            title,
            description,
            points,
            condition,
            isActive,
            startDate: startDate ? new Date(startDate) : undefined,
            endDate: endDate ? new Date(endDate) : undefined,
            maxAssignments
        });

        this.response.redirect = this.url('task_admin_list');
    }
}

class TaskAdminDeleteHandler extends Handler {
    @param('taskId', Types.ObjectId)
    async post(domainId: string, taskId: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await TaskSystemModel.deleteTask(domainId, taskId);
        this.response.redirect = this.url('task_admin_list');
    }
}

class TaskAdminAssignHandler extends Handler {
    @param('taskId', Types.ObjectId)
    async get(domainId: string, taskId: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        const task = await TaskSystemModel.getTask(domainId, taskId);
        if (!task) throw new NotFoundError('任务不存在');

        const assignments = await TaskSystemModel.getTaskAssignments(domainId, taskId);
        const uids = [...new Set(assignments.map(a => a.userId))];
        const udict = await UserModel.getList(domainId, uids);

        this.response.template = 'task_admin_assign.html';
        this.response.body = {
            task,
            assignments,
            udict,
            presets: TaskSystemModel.getPresets()
        };
    }

    @param('taskId', Types.ObjectId)
    @param('userId', Types.Int)
    async post(domainId: string, taskId: ObjectId, userId: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await TaskSystemModel.assignTask(domainId, taskId, userId, this.user._id);
        this.back();
    }
}

class TaskCenterHandler extends Handler {
    async get({ domainId }: any, page = 1) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        
        const { docs: tasks } = await TaskSystemModel.getTaskList(domainId, { 
            isActive: true,
            $or: [
                { endDate: { $exists: false } },
                { endDate: { $gte: new Date() } }
            ]
        }, page);

        const userAssignments = await TaskSystemModel.getUserAssignments(domainId, this.user._id);
        const assignedTaskIds = new Set(userAssignments.filter(a => a.status !== 'cancelled').map(a => a.taskId.toString()));

        this.response.template = 'task_center.html';
        this.response.body = {
            tasks,
            userAssignments,
            assignedTaskIds,
            page
        };
    }
}

class TaskClaimHandler extends Handler {
    @param('taskId', Types.ObjectId)
    async post(domainId: string, taskId: ObjectId) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        await TaskSystemModel.assignTask(domainId, taskId, this.user._id, 0);
        this.response.redirect = this.url('task_my');
    }
}

class TaskCancelHandler extends Handler {
    @param('assignmentId', Types.ObjectId)
    async post(domainId: string, assignmentId: ObjectId) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        await TaskSystemModel.cancelAssignment(domainId, assignmentId, this.user._id);
        this.response.redirect = this.url('task_my');
    }
}

class TaskMyHandler extends Handler {
    async get({ domainId }: any) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        
        const assignments = await TaskSystemModel.getUserAssignments(domainId, this.user._id);
        const taskIds = [...new Set(assignments.map(a => a.taskId))];
        
        const tasks: Record<string, TaskDoc> = {};
        for (const taskId of taskIds) {
            const task = await TaskSystemModel.getTask(domainId, taskId);
            if (task) tasks[taskId.toString()] = task;
        }

        for (const assignment of assignments) {
            if (assignment.status === 'pending') {
                const result = await TaskSystemModel.checkTaskCompletion(domainId, assignment._id);
                assignment.progress = result.progress;
                if (result.completed) {
                    assignment.status = 'completed';
                }
            }
        }

        this.response.template = 'task_my.html';
        this.response.body = {
            assignments,
            tasks,
            presets: TaskSystemModel.getPresets()
        };
    }
}

class TaskDetailHandler extends Handler {
    @param('taskId', Types.ObjectId)
    async get(domainId: string, taskId: ObjectId) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        
        const task = await TaskSystemModel.getTask(domainId, taskId);
        if (!task) throw new NotFoundError('任务不存在');

        // 获取创建者信息
        const creator = await UserModel.getById(domainId, task.createdBy);

        // 获取认领人数
        const assignmentCount = await collTaskAssignment.countDocuments({
            domainId,
            taskId,
            status: { $ne: 'cancelled' }
        });

        const assignment = await collTaskAssignment.findOne({
            domainId,
            taskId,
            userId: this.user._id,
            status: { $ne: 'cancelled' }
        });

        let progress: Record<string, TaskPointResult> = {};
        if (assignment) {
            const result = await TaskSystemModel.checkTaskCompletion(domainId, assignment._id);
            progress = result.progress;
        }

        this.response.template = 'task_detail.html';
        this.response.body = {
            task,
            creator,
            assignmentCount,
            assignment,
            progress,
            presets: TaskSystemModel.getPresets()
        };
    }
}

class TaskStatsHandler extends Handler {
    async get({ domainId }: any) {
        this.checkPriv(PRIV.PRIV_USER_PROFILE);
        
        const assignments = await TaskSystemModel.getUserAssignments(domainId, this.user._id);
        
        const stats = {
            total: assignments.length,
            pending: assignments.filter(a => a.status === 'pending').length,
            completed: assignments.filter(a => a.status === 'completed').length,
            cancelled: assignments.filter(a => a.status === 'cancelled').length
        };

        const taskIds = [...new Set(assignments.map(a => a.taskId))];
        const tasks: Record<string, TaskDoc> = {};
        for (const taskId of taskIds) {
            const task = await TaskSystemModel.getTask(domainId, taskId);
            if (task) tasks[taskId.toString()] = task;
        }

        for (const assignment of assignments) {
            if (assignment.status === 'pending') {
                const result = await TaskSystemModel.checkTaskCompletion(domainId, assignment._id);
                assignment.progress = result.progress;
            }
        }

        this.response.template = 'task_stats.html';
        this.response.body = {
            assignments,
            tasks,
            stats,
            presets: TaskSystemModel.getPresets()
        };
    }
}

// ============ 比赛分数路由处理器 ============

// 比赛分数总览
class ContestScoreOverviewHandler extends Handler {
    async get() {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        this.response.template = 'contest_score_overview.html';
        this.response.body = {
            contestTypes: [
                { id: 'pat', name: 'PAT', description: 'Programming Ability Test - 浙大PAT考试', icon: '🎯', route: 'contest_score_pat' },
                { id: 'gplt', name: '天梯赛', description: 'GPLT - 团体程序设计天梯赛', icon: '🏆', route: 'contest_score_gplt' },
                { id: 'csp', name: 'CSP', description: 'CCF软件能力认证', icon: '🏅', route: 'contest_score_csp' }
            ]
        };
    }
}

// PAT 分数管理
class ContestScorePATHandler extends Handler {
    @param('level', Types.String, true)
    @param('page', Types.PositiveInt, true)
    async get(domainId: string, level = 'advanced', page = 1) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        const validLevel = ['advanced', 'basic'].includes(level) ? level : 'advanced';
        const { docs, count, pageSize } = await ContestScoreModel.getPATScores(domainId, validLevel as any, {}, page);
        
        // 获取用户信息
        const uids = [...new Set(docs.map(d => d.userId))];
        const creatorIds = [...new Set(docs.map(d => d.createdBy).filter(Boolean))];
        const allUids = [...new Set([...uids, ...creatorIds])];
        const udict = await UserModel.getList(domainId, allUids);

        this.response.template = 'contest_score_pat.html';
        this.response.body = {
            scores: docs,
            udict,
            level: validLevel,
            page,
            pageCount: Math.ceil(count / pageSize),
            currentYear: new Date().getFullYear(),
            seasons: [
                { id: 'spring', name: '春季' },
                { id: 'summer', name: '夏季' },
                { id: 'autumn', name: '秋季' },
                { id: 'winter', name: '冬季' }
            ]
        };
    }

    @param('userId', Types.PositiveInt)
    @param('level', Types.String)
    @param('year', Types.PositiveInt)
    @param('season', Types.String)
    @param('score', Types.Float)
    async post(domainId: string, userId: number, level: string, year: number, season: string, score: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (!['advanced', 'basic'].includes(level)) {
            throw new Error('Invalid level');
        }
        if (!['spring', 'summer', 'autumn', 'winter'].includes(season)) {
            throw new Error('Invalid season');
        }
        if (score < 0 || score > 100) {
            throw new Error('Score must be between 0 and 100');
        }

        await ContestScoreModel.addPATScore(domainId, {
            userId,
            level: level as 'advanced' | 'basic',
            year,
            season: season as any,
            score,
            createdBy: this.user._id
        });

        this.response.body = { success: true };
        this.response.redirect = this.url('contest_score_pat', { query: { level } });
    }
}

// PAT 分数删除
class ContestScorePATDeleteHandler extends Handler {
    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await ContestScoreModel.deletePATScore(domainId, id);
        this.response.body = { success: true };
    }
}

// PAT 分数编辑
class ContestScorePATEditHandler extends Handler {
    @param('id', Types.ObjectId)
    @param('year', Types.PositiveInt)
    @param('season', Types.String)
    @param('score', Types.Float)
    async post(domainId: string, id: ObjectId, year: number, season: string, score: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (year < 2010 || year > 2100) {
            throw new Error('Invalid year');
        }
        if (!['spring', 'summer', 'autumn', 'winter'].includes(season)) {
            throw new Error('Invalid season');
        }
        if (score < 0 || score > 100) {
            throw new Error('Score must be between 0 and 100');
        }
        
        await ContestScoreModel.updatePATScore(domainId, id, {
            year,
            season: season as 'spring' | 'summer' | 'autumn' | 'winter',
            score,
            updatedBy: this.user._id
        });
        
        this.response.body = { success: true };
    }
}

// GPLT 天梯赛分数管理
class ContestScoreGPLTHandler extends Handler {
    @param('level', Types.String, true)
    @param('page', Types.PositiveInt, true)
    async get(domainId: string, level = 'school', page = 1) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        const validLevel = ['school', 'national'].includes(level) ? level : 'school';
        const { docs, count, pageSize } = await ContestScoreModel.getGPLTScores(domainId, validLevel as any, {}, page);
        
        // 获取用户信息
        const uids = [...new Set(docs.map(d => d.userId))];
        const creatorIds = [...new Set(docs.map(d => d.createdBy).filter(Boolean))];
        const allUids = [...new Set([...uids, ...creatorIds])];
        const udict = await UserModel.getList(domainId, allUids);

        this.response.template = 'contest_score_gplt.html';
        this.response.body = {
            scores: docs,
            udict,
            level: validLevel,
            page,
            pageCount: Math.ceil(count / pageSize),
            currentYear: new Date().getFullYear()
        };
    }

    @param('userId', Types.PositiveInt)
    @param('level', Types.String)
    @param('year', Types.PositiveInt)
    @param('score', Types.Float)
    @param('rank', Types.PositiveInt, true)
    async post(domainId: string, userId: number, level: string, year: number, score: number, rank?: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (!['school', 'national'].includes(level)) {
            throw new Error('Invalid level');
        }
        if (score < 0 || score > 290) {
            throw new Error('Score must be between 0 and 290');
        }

        await ContestScoreModel.addGPLTScore(domainId, {
            userId,
            level: level as 'school' | 'national',
            year,
            score,
            rank,
            createdBy: this.user._id
        });

        this.response.body = { success: true };
        this.response.redirect = this.url('contest_score_gplt', { query: { level } });
    }
}

// GPLT 天梯赛分数删除
class ContestScoreGPLTDeleteHandler extends Handler {
    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await ContestScoreModel.deleteGPLTScore(domainId, id);
        this.response.body = { success: true };
    }
}

// GPLT 天梯赛分数编辑
class ContestScoreGPLTEditHandler extends Handler {
    @param('id', Types.ObjectId)
    @param('year', Types.PositiveInt)
    @param('score', Types.Float)
    @param('rank', Types.PositiveInt, true)
    async post(domainId: string, id: ObjectId, year: number, score: number, rank?: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (year < 2010 || year > 2100) {
            throw new Error('Invalid year');
        }
        if (score < 0 || score > 290) {
            throw new Error('Score must be between 0 and 290');
        }
        
        await ContestScoreModel.updateGPLTScore(domainId, id, {
            year,
            score,
            rank,
            updatedBy: this.user._id
        });
        
        this.response.body = { success: true };
    }
}

// CSP 认证分数管理
class ContestScoreCSPHandler extends Handler {
    @param('page', Types.PositiveInt, true)
    async get(domainId: string, page = 1) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        const { docs, count, pageSize } = await ContestScoreModel.getCSPScores(domainId, {}, page);
        
        // 获取用户信息
        const uids = [...new Set(docs.map(d => d.userId))];
        const creatorIds = [...new Set(docs.map(d => d.createdBy).filter(Boolean))];
        const allUids = [...new Set([...uids, ...creatorIds])];
        const udict = await UserModel.getList(domainId, allUids);

        this.response.template = 'contest_score_csp.html';
        this.response.body = {
            scores: docs,
            udict,
            page,
            pageCount: Math.ceil(count / pageSize)
        };
    }

    @param('userId', Types.PositiveInt)
    @param('round', Types.PositiveInt)
    @param('score', Types.Float)
    async post(domainId: string, userId: number, round: number, score: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (round < 1 || round > 100) {
            throw new Error('Invalid round');
        }
        if (score < 0 || score > 500) {
            throw new Error('Score must be between 0 and 500');
        }

        await ContestScoreModel.addCSPScore(domainId, {
            userId,
            round,
            score,
            createdBy: this.user._id
        });

        this.response.body = { success: true };
        this.response.redirect = this.url('contest_score_csp');
    }
}

// CSP 认证分数删除
class ContestScoreCSPDeleteHandler extends Handler {
    @param('id', Types.ObjectId)
    async post(domainId: string, id: ObjectId) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await ContestScoreModel.deleteCSPScore(domainId, id);
        this.response.body = { success: true };
    }
}

// CSP 认证分数编辑
class ContestScoreCSPEditHandler extends Handler {
    @param('id', Types.ObjectId)
    @param('round', Types.PositiveInt)
    @param('score', Types.Float)
    async post(domainId: string, id: ObjectId, round: number, score: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        
        if (round < 1 || round > 100) {
            throw new Error('Invalid round');
        }
        if (score < 0 || score > 500) {
            throw new Error('Score must be between 0 and 500');
        }
        
        await ContestScoreModel.updateCSPScore(domainId, id, {
            round,
            score,
            updatedBy: this.user._id
        });
        
        this.response.body = { success: true };
    }
}

// 用户搜索 API
class UserSearchAPIHandler extends Handler {
    @param('keyword', Types.String)
    async get(domainId: string, keyword: string) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        const users = await ContestScoreModel.searchUsers(domainId, keyword);
        this.response.body = users;
    }
}

// 获取用户PAT分数
class UserPATScoresAPIHandler extends Handler {
    @param('userId', Types.PositiveInt)
    async get(domainId: string, userId: number) {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        const scores = await ContestScoreModel.getPATScoresByUser(domainId, userId);
        this.response.body = scores;
    }
}

// ============ 插件入口 ============
export async function apply(ctx: Context) {
    // 管理员路由
    ctx.Route('task_admin_list', '/task/admin', TaskAdminListHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('task_admin_create', '/task/admin/create', TaskAdminCreateHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('task_admin_edit', '/task/admin/:taskId/edit', TaskAdminEditHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('task_admin_delete', '/task/admin/:taskId/delete', TaskAdminDeleteHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('task_admin_assign', '/task/admin/:taskId/assign', TaskAdminAssignHandler, PRIV.PRIV_EDIT_SYSTEM);

    // 比赛分数管理路由
    ctx.Route('contest_score_overview', '/contest-score', ContestScoreOverviewHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_pat', '/contest-score/pat', ContestScorePATHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_pat_delete', '/contest-score/pat/delete', ContestScorePATDeleteHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_pat_edit', '/contest-score/pat/edit', ContestScorePATEditHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('api_user_search', '/api/user/search', UserSearchAPIHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('api_user_pat_scores', '/api/user/pat-scores', UserPATScoresAPIHandler, PRIV.PRIV_EDIT_SYSTEM);

    // GPLT 天梯赛分数管理路由
    ctx.Route('contest_score_gplt', '/contest-score/gplt', ContestScoreGPLTHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_gplt_delete', '/contest-score/gplt/delete', ContestScoreGPLTDeleteHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_gplt_edit', '/contest-score/gplt/edit', ContestScoreGPLTEditHandler, PRIV.PRIV_EDIT_SYSTEM);

    // CSP 认证分数管理路由
    ctx.Route('contest_score_csp', '/contest-score/csp', ContestScoreCSPHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_csp_delete', '/contest-score/csp/delete', ContestScoreCSPDeleteHandler, PRIV.PRIV_EDIT_SYSTEM);
    ctx.Route('contest_score_csp_edit', '/contest-score/csp/edit', ContestScoreCSPEditHandler, PRIV.PRIV_EDIT_SYSTEM);

    // 用户路由
    ctx.Route('task_center', '/task', TaskCenterHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('task_claim', '/task/:taskId/claim', TaskClaimHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('task_cancel', '/task/assignment/:assignmentId/cancel', TaskCancelHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('task_my', '/task/my', TaskMyHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('task_detail', '/task/:taskId', TaskDetailHandler, PRIV.PRIV_USER_PROFILE);
    ctx.Route('task_stats', '/task/stats', TaskStatsHandler, PRIV.PRIV_USER_PROFILE);

    // 添加导航
    ctx.injectUI('Nav', 'task_center', { prefix: 'task' });
    ctx.injectUI('ControlPanel', 'task_admin_list', { icon: 'flag' });
    ctx.injectUI('ControlPanel', 'contest_score_overview', { icon: 'trophy' });

    // 国际化
    ctx.i18n.load('zh', {
        // 导航
        task_center: '任务中心',
        task_admin_list: '任务管理',
        
        // 页面标题
        'Task System': '任务系统',
        'Task Center': '任务中心',
        'Task Management': '任务管理',
        'My Tasks': '我的任务',
        'Task Statistics': '任务统计',
        'Create Task': '创建任务',
        'Edit Task': '编辑任务',
        'Delete Task': '删除任务',
        'Assign Task': '分配任务',
        
        // 表单字段
        'Basic Information': '基本信息',
        'Task Name': '任务名称',
        'Task Description': '任务描述',
        'Task Points': '任务点',
        'Task Point': '任务点',
        'Task Point Presets': '任务点预设',
        'Condition': '满足条件',
        'Condition Type': '条件类型',
        'Completion Condition': '完成条件',
        'All Points': '全部满足',
        'Group Condition': '分组条件',
        'Start Date': '开始日期',
        'End Date': '结束日期',
        'Max Assignments': '最大认领数',
        'Current Assignments': '当前认领数',
        'Status': '状态',
        'Actions': '操作',
        'Assignments': '认领数',
        'Created By': '创建者',
        'Created by': '创建者',
        'Created at': '创建时间',
        'Claimed at': '认领时间',
        'Claimed by': '认领人数',
        'Assigned Time': '分配时间',
        
        // 状态
        'Active': '启用',
        'Inactive': '停用',
        'Claimed': '已认领',
        'Completed': '已完成',
        'Pending': '进行中',
        'In Progress': '进行中',
        'Cancelled': '已取消',
        'Cannot Claim': '不可认领',
        
        // 按钮和操作
        'Claim': '认领',
        'Cancel': '取消',
        'Claim Task': '认领任务',
        'Claim This Task': '认领此任务',
        'Cancel Task': '取消任务',
        'View Details': '查看详情',
        'View Progress': '查看进度',
        'Assign': '分配',
        'Assign Users': '分配用户',
        'Batch Assign': '批量分配',
        'Add Task Point': '添加任务点',
        'Add Group': '添加分组',
        'Remove': '移除',
        'Save': '保存',
        'Save Task': '保存任务',
        'Back': '返回',
        'Edit': '编辑',
        'Delete': '删除',
        'Filter': '筛选',
        'Search': '搜索',
        'Previous': '上一页',
        'Next': '下一页',
        'All': '全部',
        'Export Data': '导出数据',
        'Export as CSV': '导出为CSV',
        'Export as JSON': '导出为JSON',
        'Manage Assignments': '管理分配',
        
        // 提示文本
        'Enter task name': '输入任务名称',
        'Enter task description (supports Markdown)': '输入任务描述（支持Markdown）',
        'Leave empty for unlimited': '留空表示不限制',
        'Search tasks...': '搜索任务...',
        'Search user...': '搜索用户...',
        'Enter user IDs, one per line or separated by comma': '输入用户ID，每行一个或用逗号分隔',
        'Optional note for this assignment': '可选的分配备注',
        'Click preset below to add task points. You can drag to reorder.': '点击下方预设添加任务点，可拖拽排序',
        'Drag to reorder': '拖拽排序',
        'Task preview will appear here': '任务预览将显示在这里',
        'No description provided': '暂无描述',
        'No time limit': '无时间限制',
        'No tasks available': '暂无可用任务',
        'No assignments': '暂无任务',
        'No users assigned to this task yet': '暂无用户认领此任务',
        'No users have claimed this task yet': '暂无用户认领此任务',
        'You have not claimed any tasks yet': '您还没有认领任何任务',
        'You have not claimed this task': '您还没有认领此任务',
        'Check back later for new tasks': '稍后再来查看新任务',
        'Browse Tasks': '浏览任务',
        'Export task completion data for analysis': '导出任务完成数据用于分析',
        'This task is currently inactive': '此任务当前未启用',
        'This task has reached max assignments': '此任务已达到最大认领数',
        
        // 确认对话框
        'Are you sure to delete this task?': '确定要删除此任务吗？',
        'Are you sure you want to cancel this task?': '确定要取消此任务吗？',
        'Confirm remove this assignment?': '确定要移除此分配吗？',
        'Please add at least one task point': '请至少添加一个任务点',
        
        // 任务点相关
        'points': '个任务点',
        'points completed': '个任务点已完成',
        'points in this group': '个任务点在此分组',
        'claimed': '人已认领',
        'users': '位用户',
        'No task points added yet': '暂未添加任务点',
        'Task Description': '任务描述',
        'Task Points': '任务点',
        'My Progress': '我的进度',
        'Task Completed!': '任务已完成！',
        'Admin Assigned': '管理员分配',
        'Cannot Cancel': '无法取消',
        'Self Claimed': '自行认领',
        'Complete all task points to finish this task': '完成所有任务点即可完成此任务',
        'Complete the following groups': '完成以下分组要求',
        'Group': '分组',
        'Need': '需要',
        'My Tasks': '我的任务',
        'From': '从',
        'Until': '到',
        'Progress': '进度',
        
        // 类型和标签
        'Type': '类型',
        'User': '用户',
        'User ID': '用户ID',
        'User IDs': '用户ID列表',
        'Assign Note': '分配备注',
        'Assigned': '已分配',
        'Assigned By': '分配者',
        'Self Claimed': '自主认领',
        'Admin Assigned': '管理员分配',
        'Cannot Cancel': '不可取消',
        'Assigned Users': '已分配用户',
        'Can Claim': '可认领',
        
        // 统计相关
        'Progress': '进度',
        'Total Tasks': '任务总数',
        'Total Assignments': '总分配数',
        'Completion Rate': '完成率',
        'Completed Points': '已完成任务点',
        'Task Points Completion': '任务点完成情况',
        'User Progress': '用户进度',
        'Progress (High to Low)': '进度（高到低）',
        'Progress (Low to High)': '进度（低到高）',
        'Latest Claimed': '最新认领',
        'Earliest Claimed': '最早认领',
        'Task Completed!': '任务已完成！',
        'Task Information': '任务信息',
        
        // 条件相关
        'All task points must be completed': '必须完成所有任务点',
        'Flexible group requirements': '灵活的分组要求',
        'Complete all task points to finish this task': '完成所有任务点即可完成此任务',
        'Complete the following groups': '完成以下分组要求',
        'Group': '分组',
        'Select Task Points': '选择任务点',
        'Require': '需要',
        'Need': '需要',
        'Mode': '模式',
        'Any One': '满足其一',
        'At Least': '至少完成',
        'items': '项',
        'all': '全部',
        'any': '任意',
        'at least': '至少',
        'of': '/',
        'Available Task Points': '可用任务点',
        'All task points have been assigned to groups': '所有任务点已分配到分组',
        'Drag task points here': '将任务点拖到此处',
        'Drag task points from the right panel into groups. Each group can have different completion requirements.': '从上方拖拽任务点到分组中，每个分组可以设置不同的完成要求',
        'When this mode is selected, users must complete ALL task points to finish the task.': '选择此模式时，用户必须完成所有任务点才能完成任务',
        'Need to complete:': '需要完成：',
        'task points': '个任务点',
        'Complete all': '完成全部',
        'task points not assigned to any group': '个任务点未分配到任何分组',
        'Warning:': '警告：',
        'Please add at least one group': '请至少添加一个分组',
        
        // 日期相关
        'From': '从',
        'Until': '至',
        
        // 预览和提示
        'Preview & Save': '预览与保存',
        'Preview': '预览',
        'Tips': '提示',
        'Fill in the basic task information': '填写任务基本信息',
        'Task description supports Markdown': '任务描述支持 Markdown 格式',
        'Leave date fields empty for no time restriction': '日期留空表示不限时间',
        'Max assignments limits how many users can claim': '最大认领数限制可认领用户数量',
        'Click preset to add task points. Only the drag handle can be used for reordering.': '点击预设添加任务点，只能通过拖拽手柄进行排序',
        'Click presets on the right to add': '点击右侧预设添加',
        
        // 比赛分数管理
        contest_score_overview: '比赛分数管理',
        'Contest Score Management': '比赛分数管理',
        'Contest Types': '比赛类型',
        'Select a contest type to manage scores': '选择一个比赛类型来管理分数',
        'Manage Scores': '管理分数',
        'PAT Score Management': 'PAT 分数管理',
        'PAT Advanced': 'PAT 甲级',
        'PAT Basic': 'PAT 乙级',
        'Advanced': '甲级',
        'Basic': '乙级',
        'Year': '年份',
        'Season': '季节',
        'Score': '分数',
        'Spring': '春季',
        'Summer': '夏季',
        'Autumn': '秋季',
        'Winter': '冬季',
        'Add Score': '添加分数',
        'Add PAT Score': '添加 PAT 分数',
        'Select User': '选择用户',
        'Search user...': '搜索用户...',
        'Select Level': '选择级别',
        'Select Year': '选择年份',
        'Select Season': '选择季节',
        'Enter Score': '输入分数',
        'Score (0-100)': '分数 (0-100)',
        'No scores recorded yet': '暂无分数记录',
        'Start by adding a new score record': '点击上方按钮添加新的分数记录',
        'Recorded by': '录入者',
        'Recorded at': '录入时间',
        'Updated at': '更新时间',
        'Delete Score': '删除分数',
        'Are you sure to delete this score record?': '确定要删除此分数记录吗？',
        'User Scores': '用户分数',
        'Best Score': '最高分',
        'Total Records': '记录总数',
        'Score updated': '分数已更新',
        'Score added': '分数已添加',
        'Score deleted': '分数已删除',
        'Invalid score': '分数无效',
        'Invalid year': '年份无效',
        'Invalid season': '季节无效',
        'User not found': '用户不存在',
        'Programming Ability Test': '程序设计能力考试',
        'Searching...': '搜索中...',
        'Search failed': '搜索失败',
        'Delete failed': '删除失败',
        'Save failed': '保存失败',
        'Please select a user': '请选择用户',
        'Score Records': '分数记录',
        'Coming Soon': '即将推出',
        'Click to edit': '点击编辑',
        
        // PAT 任务点预设
        'PAT指定考试分数': 'PAT指定考试分数',
        'PAT任意考试达标': 'PAT任意考试达标',
        '用户在指定的PAT考试中达到指定分数以上': '用户在指定的PAT考试中达到指定分数以上',
        '用户有任意一场PAT考试达到指定分数以上即可': '用户有任意一场PAT考试达到指定分数以上即可',
        'PAT等级': 'PAT等级',
        '考试年份': '考试年份',
        '考试季节': '考试季节',
        '最低分数要求': '最低分数要求',
        '甲级': '甲级',
        '乙级': '乙级',
        
        // GPLT 天梯赛
        'GPLT Score Management': '天梯赛分数管理',
        'School Contest': '校赛',
        'National Contest': '国赛',
        'Add GPLT Score': '添加天梯赛分数',
        'Score (0-290)': '分数 (0-290)',
        'Rank': '排名',
        'Optional': '可选',
        '天梯赛指定年份分数': '天梯赛指定年份分数',
        '天梯赛任意年份达标': '天梯赛任意年份达标',
        '用户在指定年份的天梯赛中达到指定分数以上': '用户在指定年份的天梯赛中达到指定分数以上',
        '用户有任意一年天梯赛达到指定分数以上即可': '用户有任意一年天梯赛达到指定分数以上即可',
        '比赛级别': '比赛级别',
        '比赛年份': '比赛年份',
        '校赛': '校赛',
        '国赛': '国赛',
        
        // CSP 认证
        'CSP Score Management': 'CSP 认证分数管理',
        'Add CSP Score': '添加 CSP 分数',
        'CSP Score Records': 'CSP 分数记录',
        'Round': '次数',
        'Score (0-500)': '分数 (0-500)',
        'e.g. 37': '如 37',
        'Invalid round': '认证次数无效',
        'CSP指定次数分数': 'CSP指定次数分数',
        'CSP任意次数达标': 'CSP任意次数达标',
        '用户在指定次数的CSP认证中达到指定分数以上': '用户在指定次数的CSP认证中达到指定分数以上',
        '用户有任意一次CSP认证达到指定分数以上即可': '用户有任意一次CSP认证达到指定分数以上即可',
        '认证次数（第几次）': '认证次数（第几次）'
    });

    ctx.i18n.load('en', {
        task_center: 'Task Center',
        task_admin_list: 'Task Management',
        contest_score_overview: 'Contest Score',
        'PAT指定考试分数': 'PAT Specific Exam Score',
        'PAT任意考试达标': 'PAT Any Exam Pass',
        '用户在指定的PAT考试中达到指定分数以上': 'User must achieve specified score in specific PAT exam',
        '用户有任意一场PAT考试达到指定分数以上即可': 'User must achieve specified score in any PAT exam',
        'PAT等级': 'PAT Level',
        '考试年份': 'Exam Year',
        '考试季节': 'Exam Season',
        '最低分数要求': 'Minimum Score Required',
        '甲级': 'Advanced',
        '乙级': 'Basic',
        'GPLT Score Management': 'GPLT Score Management',
        'School Contest': 'School Contest',
        'National Contest': 'National Contest',
        'Add GPLT Score': 'Add GPLT Score',
        'Score (0-290)': 'Score (0-290)',
        'Rank': 'Rank',
        'Optional': 'Optional',
        '天梯赛指定年份分数': 'GPLT Specific Year Score',
        '天梯赛任意年份达标': 'GPLT Any Year Pass',
        '用户在指定年份的天梯赛中达到指定分数以上': 'User must achieve specified score in specific year GPLT',
        '用户有任意一年天梯赛达到指定分数以上即可': 'User must achieve specified score in any GPLT',
        '比赛级别': 'Contest Level',
        '比赛年份': 'Contest Year',
        '校赛': 'School',
        '国赛': 'National',
        'CSP Score Management': 'CSP Score Management',
        'Add CSP Score': 'Add CSP Score',
        'CSP Score Records': 'CSP Score Records',
        'Round': 'Round',
        'Score (0-500)': 'Score (0-500)',
        'e.g. 37': 'e.g. 37',
        'Invalid round': 'Invalid round',
        'CSP指定次数分数': 'CSP Specific Round Score',
        'CSP任意次数达标': 'CSP Any Round Pass',
        '用户在指定次数的CSP认证中达到指定分数以上': 'User must achieve specified score in specific CSP round',
        '用户有任意一次CSP认证达到指定分数以上即可': 'User must achieve specified score in any CSP round',
        '认证次数（第几次）': 'Round Number'
    });

    // 导出模型
    global.Hydro.model.taskSystem = TaskSystemModel;
    global.Hydro.model.contestScore = ContestScoreModel;
}
