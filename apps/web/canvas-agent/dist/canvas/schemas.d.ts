import { z } from "zod";
/** Canvas Agent 对外提供的工具名称。 */
export declare const toolNames: readonly ["site_navigate", "canvas_list_projects", "canvas_get_state", "canvas_get_selection", "canvas_export_snapshot", "canvas_apply_ops", "canvas_create_node", "canvas_create_attachment_nodes", "canvas_create_text_node", "canvas_create_text_nodes", "canvas_create_config_node", "canvas_create_image_prompt_flow", "canvas_create_generation_flow", "canvas_generate_text", "canvas_generate_image", "canvas_generate_video", "canvas_generate_audio", "canvas_update_node", "canvas_update_node_text", "canvas_move_nodes", "canvas_resize_node", "canvas_delete_nodes", "canvas_connect_nodes", "canvas_select_nodes", "canvas_set_viewport", "canvas_run_generation", "generation_get_status", "workbench_image_get_config", "workbench_image_generate", "workbench_video_get_config", "workbench_video_generate", "prompts_search", "assets_list", "assets_add"];
export type ToolName = (typeof toolNames)[number];
export declare const canvasOpSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"add_node">;
    nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
    id: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    x: z.ZodOptional<z.ZodNumber>;
    y: z.ZodOptional<z.ZodNumber>;
    width: z.ZodOptional<z.ZodNumber>;
    height: z.ZodOptional<z.ZodNumber>;
    position: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
    }, {
        x: number;
        y: number;
    }>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"add_node">;
    nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
    id: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    x: z.ZodOptional<z.ZodNumber>;
    y: z.ZodOptional<z.ZodNumber>;
    width: z.ZodOptional<z.ZodNumber>;
    height: z.ZodOptional<z.ZodNumber>;
    position: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
    }, {
        x: number;
        y: number;
    }>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"add_node">;
    nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
    id: z.ZodOptional<z.ZodString>;
    title: z.ZodOptional<z.ZodString>;
    x: z.ZodOptional<z.ZodNumber>;
    y: z.ZodOptional<z.ZodNumber>;
    width: z.ZodOptional<z.ZodNumber>;
    height: z.ZodOptional<z.ZodNumber>;
    position: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
    }, {
        x: number;
        y: number;
    }>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"update_node">;
    id: z.ZodString;
    patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"update_node">;
    id: z.ZodString;
    patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"update_node">;
    id: z.ZodString;
    patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"delete_node">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"delete_node">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"delete_node">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"delete_connections">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    all: z.ZodOptional<z.ZodBoolean>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"delete_connections">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    all: z.ZodOptional<z.ZodBoolean>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"delete_connections">;
    id: z.ZodOptional<z.ZodString>;
    ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    all: z.ZodOptional<z.ZodBoolean>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"connect_nodes">;
    id: z.ZodOptional<z.ZodString>;
    fromNodeId: z.ZodString;
    toNodeId: z.ZodString;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"connect_nodes">;
    id: z.ZodOptional<z.ZodString>;
    fromNodeId: z.ZodString;
    toNodeId: z.ZodString;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"connect_nodes">;
    id: z.ZodOptional<z.ZodString>;
    fromNodeId: z.ZodString;
    toNodeId: z.ZodString;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"set_viewport">;
    viewport: z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        k: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        k: number;
    }, {
        x: number;
        y: number;
        k: number;
    }>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"set_viewport">;
    viewport: z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        k: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        k: number;
    }, {
        x: number;
        y: number;
        k: number;
    }>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"set_viewport">;
    viewport: z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        k: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        k: number;
    }, {
        x: number;
        y: number;
        k: number;
    }>;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"select_nodes">;
    ids: z.ZodArray<z.ZodString, "many">;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"select_nodes">;
    ids: z.ZodArray<z.ZodString, "many">;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"select_nodes">;
    ids: z.ZodArray<z.ZodString, "many">;
}, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
    type: z.ZodLiteral<"run_generation">;
    nodeId: z.ZodString;
    mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
    prompt: z.ZodOptional<z.ZodString>;
}, "passthrough", z.ZodTypeAny, z.objectOutputType<{
    type: z.ZodLiteral<"run_generation">;
    nodeId: z.ZodString;
    mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
    prompt: z.ZodOptional<z.ZodString>;
}, z.ZodTypeAny, "passthrough">, z.objectInputType<{
    type: z.ZodLiteral<"run_generation">;
    nodeId: z.ZodString;
    mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
    prompt: z.ZodOptional<z.ZodString>;
}, z.ZodTypeAny, "passthrough">>]>;
export declare const toolInputSchemas: {
    site_navigate: z.ZodObject<{
        path: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        path: string;
    }, {
        path: string;
    }>;
    canvas_list_projects: z.ZodObject<{
        keyword: z.ZodOptional<z.ZodString>;
        page: z.ZodOptional<z.ZodNumber>;
        pageSize: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
    }, {
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
    }>;
    canvas_get_state: z.ZodObject<{}, "passthrough", z.ZodTypeAny, z.objectOutputType<{}, z.ZodTypeAny, "passthrough">, z.objectInputType<{}, z.ZodTypeAny, "passthrough">>;
    canvas_get_selection: z.ZodObject<{}, "passthrough", z.ZodTypeAny, z.objectOutputType<{}, z.ZodTypeAny, "passthrough">, z.objectInputType<{}, z.ZodTypeAny, "passthrough">>;
    canvas_export_snapshot: z.ZodObject<{}, "passthrough", z.ZodTypeAny, z.objectOutputType<{}, z.ZodTypeAny, "passthrough">, z.objectInputType<{}, z.ZodTypeAny, "passthrough">>;
    canvas_apply_ops: z.ZodObject<{
        ops: z.ZodArray<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
            type: z.ZodLiteral<"add_node">;
            nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
            id: z.ZodOptional<z.ZodString>;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
            position: z.ZodOptional<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
            }, {
                x: number;
                y: number;
            }>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"add_node">;
            nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
            id: z.ZodOptional<z.ZodString>;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
            position: z.ZodOptional<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
            }, {
                x: number;
                y: number;
            }>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"add_node">;
            nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
            id: z.ZodOptional<z.ZodString>;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
            position: z.ZodOptional<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
            }, {
                x: number;
                y: number;
            }>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"update_node">;
            id: z.ZodString;
            patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"update_node">;
            id: z.ZodString;
            patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"update_node">;
            id: z.ZodString;
            patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"delete_node">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"delete_node">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"delete_node">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"delete_connections">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
            all: z.ZodOptional<z.ZodBoolean>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"delete_connections">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
            all: z.ZodOptional<z.ZodBoolean>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"delete_connections">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
            all: z.ZodOptional<z.ZodBoolean>;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"connect_nodes">;
            id: z.ZodOptional<z.ZodString>;
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"connect_nodes">;
            id: z.ZodOptional<z.ZodString>;
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"connect_nodes">;
            id: z.ZodOptional<z.ZodString>;
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"set_viewport">;
            viewport: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                k: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                k: number;
            }, {
                x: number;
                y: number;
                k: number;
            }>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"set_viewport">;
            viewport: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                k: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                k: number;
            }, {
                x: number;
                y: number;
                k: number;
            }>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"set_viewport">;
            viewport: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                k: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                k: number;
            }, {
                x: number;
                y: number;
                k: number;
            }>;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"select_nodes">;
            ids: z.ZodArray<z.ZodString, "many">;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"select_nodes">;
            ids: z.ZodArray<z.ZodString, "many">;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"select_nodes">;
            ids: z.ZodArray<z.ZodString, "many">;
        }, z.ZodTypeAny, "passthrough">>, z.ZodObject<{
            type: z.ZodLiteral<"run_generation">;
            nodeId: z.ZodString;
            mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
            prompt: z.ZodOptional<z.ZodString>;
        }, "passthrough", z.ZodTypeAny, z.objectOutputType<{
            type: z.ZodLiteral<"run_generation">;
            nodeId: z.ZodString;
            mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
            prompt: z.ZodOptional<z.ZodString>;
        }, z.ZodTypeAny, "passthrough">, z.objectInputType<{
            type: z.ZodLiteral<"run_generation">;
            nodeId: z.ZodString;
            mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
            prompt: z.ZodOptional<z.ZodString>;
        }, z.ZodTypeAny, "passthrough">>]>, "many">;
    }, "strip", z.ZodTypeAny, {
        ops: (z.objectOutputType<{
            type: z.ZodLiteral<"add_node">;
            nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
            id: z.ZodOptional<z.ZodString>;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
            position: z.ZodOptional<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
            }, {
                x: number;
                y: number;
            }>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"update_node">;
            id: z.ZodString;
            patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"delete_node">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"delete_connections">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
            all: z.ZodOptional<z.ZodBoolean>;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"connect_nodes">;
            id: z.ZodOptional<z.ZodString>;
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"set_viewport">;
            viewport: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                k: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                k: number;
            }, {
                x: number;
                y: number;
                k: number;
            }>;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"select_nodes">;
            ids: z.ZodArray<z.ZodString, "many">;
        }, z.ZodTypeAny, "passthrough"> | z.objectOutputType<{
            type: z.ZodLiteral<"run_generation">;
            nodeId: z.ZodString;
            mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
            prompt: z.ZodOptional<z.ZodString>;
        }, z.ZodTypeAny, "passthrough">)[];
    }, {
        ops: (z.objectInputType<{
            type: z.ZodLiteral<"add_node">;
            nodeType: z.ZodOptional<z.ZodEnum<["image", "text", "config", "video", "audio"]>>;
            id: z.ZodOptional<z.ZodString>;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
            position: z.ZodOptional<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
            }, {
                x: number;
                y: number;
            }>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"update_node">;
            id: z.ZodString;
            patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"delete_node">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"delete_connections">;
            id: z.ZodOptional<z.ZodString>;
            ids: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
            all: z.ZodOptional<z.ZodBoolean>;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"connect_nodes">;
            id: z.ZodOptional<z.ZodString>;
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"set_viewport">;
            viewport: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                k: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                k: number;
            }, {
                x: number;
                y: number;
                k: number;
            }>;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"select_nodes">;
            ids: z.ZodArray<z.ZodString, "many">;
        }, z.ZodTypeAny, "passthrough"> | z.objectInputType<{
            type: z.ZodLiteral<"run_generation">;
            nodeId: z.ZodString;
            mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
            prompt: z.ZodOptional<z.ZodString>;
        }, z.ZodTypeAny, "passthrough">)[];
    }>;
    canvas_create_node: z.ZodObject<{
        nodeType: z.ZodEnum<["image", "text", "config", "video", "audio"]>;
        title: z.ZodOptional<z.ZodString>;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
        width: z.ZodOptional<z.ZodNumber>;
        height: z.ZodOptional<z.ZodNumber>;
        metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        nodeType: "image" | "video" | "audio" | "text" | "config";
        title?: string | undefined;
        metadata?: Record<string, unknown> | undefined;
        width?: number | undefined;
        height?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    }, {
        nodeType: "image" | "video" | "audio" | "text" | "config";
        title?: string | undefined;
        metadata?: Record<string, unknown> | undefined;
        width?: number | undefined;
        height?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    }>;
    canvas_create_attachment_nodes: z.ZodObject<{
        attachmentIds: z.ZodArray<z.ZodString, "many">;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
        gap: z.ZodOptional<z.ZodNumber>;
        direction: z.ZodOptional<z.ZodEnum<["row", "column"]>>;
    }, "strip", z.ZodTypeAny, {
        attachmentIds: string[];
        x?: number | undefined;
        y?: number | undefined;
        gap?: number | undefined;
        direction?: "row" | "column" | undefined;
    }, {
        attachmentIds: string[];
        x?: number | undefined;
        y?: number | undefined;
        gap?: number | undefined;
        direction?: "row" | "column" | undefined;
    }>;
    canvas_create_text_node: z.ZodObject<{
        text: z.ZodOptional<z.ZodString>;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
        title: z.ZodOptional<z.ZodString>;
        width: z.ZodOptional<z.ZodNumber>;
        height: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        text?: string | undefined;
        title?: string | undefined;
        width?: number | undefined;
        height?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    }, {
        text?: string | undefined;
        title?: string | undefined;
        width?: number | undefined;
        height?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    }>;
    canvas_create_text_nodes: z.ZodObject<{
        items: z.ZodArray<z.ZodObject<{
            text: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            width: z.ZodOptional<z.ZodNumber>;
            height: z.ZodOptional<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            text: string;
            title?: string | undefined;
            width?: number | undefined;
            height?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        }, {
            text: string;
            title?: string | undefined;
            width?: number | undefined;
            height?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        }>, "many">;
        x: z.ZodOptional<z.ZodNumber>;
        y: z.ZodOptional<z.ZodNumber>;
        gap: z.ZodOptional<z.ZodNumber>;
        direction: z.ZodOptional<z.ZodEnum<["row", "column"]>>;
    }, "strip", z.ZodTypeAny, {
        items: {
            text: string;
            title?: string | undefined;
            width?: number | undefined;
            height?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        }[];
        x?: number | undefined;
        y?: number | undefined;
        gap?: number | undefined;
        direction?: "row" | "column" | undefined;
    }, {
        items: {
            text: string;
            title?: string | undefined;
            width?: number | undefined;
            height?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        }[];
        x?: number | undefined;
        y?: number | undefined;
        gap?: number | undefined;
        direction?: "row" | "column" | undefined;
    }>;
    canvas_create_config_node: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_create_image_prompt_flow: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_create_generation_flow: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_generate_text: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_generate_image: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_generate_video: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_generate_audio: z.ZodObject<{} & {
        [x: string]: any;
    }, "strip", z.ZodTypeAny, {
        [x: string]: any;
    }, {
        [x: string]: any;
    }>;
    canvas_update_node: z.ZodObject<{
        id: z.ZodString;
        patch: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        metadata: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        metadata?: Record<string, unknown> | undefined;
        patch?: Record<string, unknown> | undefined;
    }, {
        id: string;
        metadata?: Record<string, unknown> | undefined;
        patch?: Record<string, unknown> | undefined;
    }>;
    canvas_update_node_text: z.ZodObject<{
        id: z.ZodString;
        text: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        text: string;
        id: string;
        title?: string | undefined;
    }, {
        text: string;
        id: string;
        title?: string | undefined;
    }>;
    canvas_move_nodes: z.ZodObject<{
        items: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            x: z.ZodOptional<z.ZodNumber>;
            y: z.ZodOptional<z.ZodNumber>;
            dx: z.ZodOptional<z.ZodNumber>;
            dy: z.ZodOptional<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            x?: number | undefined;
            y?: number | undefined;
            dx?: number | undefined;
            dy?: number | undefined;
        }, {
            id: string;
            x?: number | undefined;
            y?: number | undefined;
            dx?: number | undefined;
            dy?: number | undefined;
        }>, "many">;
    }, "strip", z.ZodTypeAny, {
        items: {
            id: string;
            x?: number | undefined;
            y?: number | undefined;
            dx?: number | undefined;
            dy?: number | undefined;
        }[];
    }, {
        items: {
            id: string;
            x?: number | undefined;
            y?: number | undefined;
            dx?: number | undefined;
            dy?: number | undefined;
        }[];
    }>;
    canvas_resize_node: z.ZodObject<{
        id: z.ZodString;
        width: z.ZodNumber;
        height: z.ZodNumber;
        freeResize: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        width: number;
        height: number;
        freeResize?: boolean | undefined;
    }, {
        id: string;
        width: number;
        height: number;
        freeResize?: boolean | undefined;
    }>;
    canvas_delete_nodes: z.ZodObject<{
        ids: z.ZodArray<z.ZodString, "many">;
    }, "strip", z.ZodTypeAny, {
        ids: string[];
    }, {
        ids: string[];
    }>;
    canvas_connect_nodes: z.ZodObject<{
        connections: z.ZodArray<z.ZodObject<{
            fromNodeId: z.ZodString;
            toNodeId: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            fromNodeId: string;
            toNodeId: string;
        }, {
            fromNodeId: string;
            toNodeId: string;
        }>, "many">;
    }, "strip", z.ZodTypeAny, {
        connections: {
            fromNodeId: string;
            toNodeId: string;
        }[];
    }, {
        connections: {
            fromNodeId: string;
            toNodeId: string;
        }[];
    }>;
    canvas_select_nodes: z.ZodObject<{
        ids: z.ZodArray<z.ZodString, "many">;
    }, "strip", z.ZodTypeAny, {
        ids: string[];
    }, {
        ids: string[];
    }>;
    canvas_set_viewport: z.ZodObject<{
        viewport: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            k: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            k: number;
        }, {
            x: number;
            y: number;
            k: number;
        }>;
    }, "strip", z.ZodTypeAny, {
        viewport: {
            x: number;
            y: number;
            k: number;
        };
    }, {
        viewport: {
            x: number;
            y: number;
            k: number;
        };
    }>;
    canvas_run_generation: z.ZodObject<{
        nodeId: z.ZodString;
        mode: z.ZodOptional<z.ZodEnum<["text", "image", "video", "audio"]>>;
        prompt: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        nodeId: string;
        mode?: "image" | "video" | "audio" | "text" | undefined;
        prompt?: string | undefined;
    }, {
        nodeId: string;
        mode?: "image" | "video" | "audio" | "text" | undefined;
        prompt?: string | undefined;
    }>;
    generation_get_status: z.ZodObject<{
        scope: z.ZodOptional<z.ZodEnum<["all", "canvas", "image", "video"]>>;
        taskId: z.ZodOptional<z.ZodString>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        limit: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        limit?: number | undefined;
        scope?: "image" | "video" | "canvas" | "all" | undefined;
        taskId?: string | undefined;
        nodeIds?: string[] | undefined;
    }, {
        limit?: number | undefined;
        scope?: "image" | "video" | "canvas" | "all" | undefined;
        taskId?: string | undefined;
        nodeIds?: string[] | undefined;
    }>;
    workbench_image_get_config: z.ZodObject<{}, "passthrough", z.ZodTypeAny, z.objectOutputType<{}, z.ZodTypeAny, "passthrough">, z.objectInputType<{}, z.ZodTypeAny, "passthrough">>;
    workbench_image_generate: z.ZodObject<{
        prompt: z.ZodString;
        model: z.ZodOptional<z.ZodString>;
        quality: z.ZodOptional<z.ZodString>;
        size: z.ZodOptional<z.ZodString>;
        count: z.ZodOptional<z.ZodNumber>;
        run: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        prompt: string;
        count?: number | undefined;
        model?: string | undefined;
        size?: string | undefined;
        quality?: string | undefined;
        run?: boolean | undefined;
    }, {
        prompt: string;
        count?: number | undefined;
        model?: string | undefined;
        size?: string | undefined;
        quality?: string | undefined;
        run?: boolean | undefined;
    }>;
    workbench_video_get_config: z.ZodObject<{}, "passthrough", z.ZodTypeAny, z.objectOutputType<{}, z.ZodTypeAny, "passthrough">, z.objectInputType<{}, z.ZodTypeAny, "passthrough">>;
    workbench_video_generate: z.ZodObject<{
        prompt: z.ZodString;
        model: z.ZodOptional<z.ZodString>;
        size: z.ZodOptional<z.ZodString>;
        seconds: z.ZodOptional<z.ZodString>;
        resolution: z.ZodOptional<z.ZodString>;
        generateAudio: z.ZodOptional<z.ZodBoolean>;
        watermark: z.ZodOptional<z.ZodBoolean>;
        mode: z.ZodOptional<z.ZodEnum<["frames", "reference"]>>;
        run: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        prompt: string;
        mode?: "frames" | "reference" | undefined;
        model?: string | undefined;
        size?: string | undefined;
        seconds?: string | undefined;
        generateAudio?: boolean | undefined;
        watermark?: boolean | undefined;
        run?: boolean | undefined;
        resolution?: string | undefined;
    }, {
        prompt: string;
        mode?: "frames" | "reference" | undefined;
        model?: string | undefined;
        size?: string | undefined;
        seconds?: string | undefined;
        generateAudio?: boolean | undefined;
        watermark?: boolean | undefined;
        run?: boolean | undefined;
        resolution?: string | undefined;
    }>;
    prompts_search: z.ZodObject<{
        keyword: z.ZodOptional<z.ZodString>;
        category: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        page: z.ZodOptional<z.ZodNumber>;
        pageSize: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
        category?: string | undefined;
        tags?: string[] | undefined;
    }, {
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
        category?: string | undefined;
        tags?: string[] | undefined;
    }>;
    assets_list: z.ZodObject<{
        kind: z.ZodOptional<z.ZodEnum<["all", "text", "image", "video"]>>;
        keyword: z.ZodOptional<z.ZodString>;
        page: z.ZodOptional<z.ZodNumber>;
        pageSize: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        kind?: "image" | "video" | "text" | "all" | undefined;
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
    }, {
        kind?: "image" | "video" | "text" | "all" | undefined;
        keyword?: string | undefined;
        page?: number | undefined;
        pageSize?: number | undefined;
    }>;
    assets_add: z.ZodObject<{
        kind: z.ZodEnum<["text", "image"]>;
        title: z.ZodString;
        content: z.ZodOptional<z.ZodString>;
        imageUrl: z.ZodOptional<z.ZodString>;
        tags: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        source: z.ZodOptional<z.ZodString>;
        note: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        kind: "image" | "text";
        title: string;
        source?: string | undefined;
        note?: string | undefined;
        content?: string | undefined;
        tags?: string[] | undefined;
        imageUrl?: string | undefined;
    }, {
        kind: "image" | "text";
        title: string;
        source?: string | undefined;
        note?: string | undefined;
        content?: string | undefined;
        tags?: string[] | undefined;
        imageUrl?: string | undefined;
    }>;
};
export declare const toolDescriptions: Record<ToolName, string>;
